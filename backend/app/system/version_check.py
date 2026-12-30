"""Read-only GitHub version & update checker with caching, ETag, and rate-limit backoff."""

from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from app.config import get_settings
from app.observability.logging import log_event

logger = logging.getLogger("career_graph.system")

GITHUB_REPO = "lucashsouza7/career-graph"
RELEASES_LATEST_URL = f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest"
RAW_VERSION_URL = f"https://raw.githubusercontent.com/{GITHUB_REPO}/main/VERSION"
COMMITS_MAIN_URL = f"https://api.github.com/repos/{GITHUB_REPO}/commits/main"
COMMITS_HTML_URL = f"https://github.com/{GITHUB_REPO}/commits/main"
ALLOWED_RELEASE_URL_PREFIX = f"https://github.com/{GITHUB_REPO}/"
UPDATE_COMMAND = "git pull --ff-only && docker compose pull && docker compose up -d"
EXTENSION_LATEST_VERSION = "0.2.3.1"
_EXTENSION_VERSION_FILE = Path("/app/EXTENSION_VERSION")

USER_AGENT = "CareerGraph-UpdateCheck"
MAX_RESPONSE_BYTES = 64 * 1024
MANUAL_REFRESH_COOLDOWN_SECONDS = 60.0

_SEMVER_RE = re.compile(r"^\s*v?(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?(?:[-+].*)?$")


@dataclass
class _VersionCheckCache:
    last_result: dict[str, Any] | None = None
    last_checked_monotonic: float = 0.0
    last_manual_refresh_monotonic: float = 0.0
    etag: str | None = None


_cache = _VersionCheckCache()


def reset_version_check_cache() -> None:
    """Reset the in-memory version check cache (used by unit tests)."""
    _cache.last_result = None
    _cache.last_checked_monotonic = 0.0
    _cache.last_manual_refresh_monotonic = 0.0
    _cache.etag = None


def _utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def parse_semver(version: str | None) -> tuple[int, ...] | None:
    """Parse a semantic version string (e.g., 'v0.10.0' or '0.2.3.1') into an int tuple."""
    if not version:
        return None
    match = _SEMVER_RE.match(version.strip())
    if not match:
        return None
    base = (int(match.group(1)), int(match.group(2)), int(match.group(3)))
    if match.group(4) is not None:
        return (*base, int(match.group(4)))
    return base


def is_newer_version(latest: str | None, current: str | None) -> bool:
    """Return True if latest semver is strictly greater than current semver."""
    latest_tuple = parse_semver(latest)
    current_tuple = parse_semver(current)
    if latest_tuple is None or current_tuple is None:
        return False
    max_len = max(len(latest_tuple), len(current_tuple))
    padded_latest = latest_tuple + (0,) * (max_len - len(latest_tuple))
    padded_current = current_tuple + (0,) * (max_len - len(current_tuple))
    return padded_latest > padded_current


def _sanitize_release_url(url: Any) -> str | None:
    if not isinstance(url, str):
        return None
    cleaned = url.strip()
    if cleaned.startswith(ALLOWED_RELEASE_URL_PREFIX):
        return cleaned
    return None


def get_extension_latest_version() -> str:
    """Return the expected browser extension version from /app/EXTENSION_VERSION or default."""
    try:
        if _EXTENSION_VERSION_FILE.is_file():
            raw = _EXTENSION_VERSION_FILE.read_text(encoding="utf-8").strip().lstrip("vV")
            if raw and parse_semver(raw) is not None:
                return raw
    except OSError:
        pass
    return EXTENSION_LATEST_VERSION


def _base_payload(
    *,
    status: str,
    current_version: str,
    current_commit: str,
    enabled: bool,
    latest_version: str | None = None,
    latest_commit: str | None = None,
    update_available: bool = False,
    release_url: str | None = None,
    checked_at: str | None = None,
) -> dict[str, Any]:
    return {
        "status": status,
        "current_version": current_version,
        "current_commit": current_commit,
        "latest_version": latest_version,
        "latest_commit": latest_commit,
        "extension_latest_version": get_extension_latest_version(),
        "update_available": update_available,
        "release_url": release_url,
        "update_command": UPDATE_COMMAND,
        "checked_at": checked_at or _utc_now(),
        "enabled": enabled,
    }


async def _bounded_get(
    client: httpx.AsyncClient,
    url: str,
    headers: dict[str, str],
) -> tuple[int, httpx.Headers, bytes]:
    """Perform a non-redirecting GET capped at MAX_RESPONSE_BYTES."""
    async with client.stream("GET", url, headers=headers, follow_redirects=False) as response:
        chunks: list[bytes] = []
        total = 0
        async for chunk in response.aiter_bytes():
            total += len(chunk)
            if total > MAX_RESPONSE_BYTES:
                raise ValueError("Upstream version response exceeded 64 KB cap.")
            chunks.append(chunk)
        return response.status_code, response.headers, b"".join(chunks)


def _emit_structured_log(result: dict[str, Any]) -> None:
    status = result["status"]
    if status == "update_available":
        log_event(
            logger,
            logging.INFO,
            "system.update_available",
            current_version=result["current_version"],
            latest_version=result["latest_version"],
            release_url=result["release_url"],
            update_command=UPDATE_COMMAND,
        )
    elif status == "up_to_date":
        log_event(
            logger,
            logging.INFO,
            "system.version_current",
            current_version=result["current_version"],
            latest_version=result["latest_version"],
        )
    else:
        log_event(
            logger,
            logging.INFO,
            "system.update_check_skipped",
            reason=status,
        )


async def check_for_updates(
    *,
    force: bool = False,
    emit_log: bool = False,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Check GitHub releases/main for newer CareerGraph versions with safe offline fallback."""
    settings = get_settings()
    current_version = (settings.app_version or "0.10.0").strip().lstrip("vV")
    current_commit = (settings.app_git_sha or "").strip()[:7]

    if not settings.update_check_enabled:
        result = _base_payload(
            status="disabled",
            current_version=current_version,
            current_commit=current_commit,
            enabled=False,
        )
        if emit_log:
            _emit_structured_log(result)
        return result

    now_mono = time.monotonic()
    if not force and _cache.last_result is not None:
        age = now_mono - _cache.last_checked_monotonic
        if age < settings.update_check_cache_ttl_seconds:
            return dict(_cache.last_result)

    if force and _cache.last_result is not None and _cache.last_manual_refresh_monotonic > 0.0:
        previous_status = _cache.last_result.get("status")
        since_manual = now_mono - _cache.last_manual_refresh_monotonic
        if previous_status != "offline" and since_manual < MANUAL_REFRESH_COOLDOWN_SECONDS:
            return dict(_cache.last_result)

    if force:
        _cache.last_manual_refresh_monotonic = now_mono

    result = await _fetch_upstream_status(
        current_version=current_version,
        current_commit=current_commit,
        timeout_seconds=settings.update_check_timeout_seconds,
        client=client,
    )
    _cache.last_result = dict(result)
    _cache.last_checked_monotonic = now_mono

    if emit_log:
        _emit_structured_log(result)
    return result


async def _fetch_upstream_status(
    *,
    current_version: str,
    current_commit: str,
    timeout_seconds: float,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    owns_client = client is None
    active_client = client or httpx.AsyncClient(
        timeout=httpx.Timeout(timeout_seconds),
        follow_redirects=False,
    )
    api_headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": USER_AGENT,
    }
    if _cache.etag:
        api_headers["If-None-Match"] = _cache.etag

    try:
        status_code, headers, body = await _bounded_get(
            active_client,
            RELEASES_LATEST_URL,
            api_headers,
        )

        if status_code == 304 and _cache.last_result is not None:
            refreshed = dict(_cache.last_result)
            refreshed["current_version"] = current_version
            refreshed["current_commit"] = current_commit
            refreshed["extension_latest_version"] = get_extension_latest_version()
            refreshed["checked_at"] = _utc_now()
            refreshed["enabled"] = True
            return refreshed

        if status_code == 200:
            etag = headers.get("etag")
            if etag:
                _cache.etag = etag
            payload = json.loads(body.decode("utf-8"))
            raw_tag = str(payload.get("tag_name") or "").strip().lstrip("vV")
            latest_version = raw_tag or None
            release_url = _sanitize_release_url(payload.get("html_url"))
            update_available = is_newer_version(latest_version, current_version)
            return _base_payload(
                status="update_available" if update_available else "up_to_date",
                current_version=current_version,
                current_commit=current_commit,
                enabled=True,
                latest_version=latest_version,
                latest_commit=None,
                update_available=update_available,
                release_url=release_url,
            )

        if status_code in (403, 429):
            prev = _cache.last_result or {}
            return _base_payload(
                status="rate_limited",
                current_version=current_version,
                current_commit=current_commit,
                enabled=True,
                latest_version=prev.get("latest_version"),
                latest_commit=prev.get("latest_commit"),
                update_available=False,
                release_url=prev.get("release_url"),
            )

        if status_code == 404:
            return await _fallback_main_branch_check(
                active_client=active_client,
                current_version=current_version,
                current_commit=current_commit,
            )

        return _base_payload(
            status="offline",
            current_version=current_version,
            current_commit=current_commit,
            enabled=True,
        )
    except (httpx.HTTPError, TimeoutError, ValueError, json.JSONDecodeError, UnicodeDecodeError):
        return _base_payload(
            status="offline",
            current_version=current_version,
            current_commit=current_commit,
            enabled=True,
        )
    finally:
        if owns_client:
            await active_client.aclose()


async def _fallback_main_branch_check(
    *,
    active_client: httpx.AsyncClient,
    current_version: str,
    current_commit: str,
) -> dict[str, Any]:
    raw_status, _, raw_body = await _bounded_get(
        active_client,
        RAW_VERSION_URL,
        {"User-Agent": USER_AGENT},
    )
    if raw_status in (403, 429):
        prev = _cache.last_result or {}
        return _base_payload(
            status="rate_limited",
            current_version=current_version,
            current_commit=current_commit,
            enabled=True,
            latest_version=prev.get("latest_version"),
            latest_commit=prev.get("latest_commit"),
            update_available=False,
            release_url=prev.get("release_url"),
        )
    if raw_status == 404:
        return await _fallback_commits_main_check(
            active_client=active_client,
            current_version=current_version,
            current_commit=current_commit,
        )
    if raw_status != 200:
        return _base_payload(
            status="offline",
            current_version=current_version,
            current_commit=current_commit,
            enabled=True,
        )

    lines = [line.strip().lstrip("vV") for line in raw_body.decode("utf-8").splitlines()]
    latest_version = next((line for line in lines if line), None)
    if is_newer_version(latest_version, current_version):
        return _base_payload(
            status="update_available",
            current_version=current_version,
            current_commit=current_commit,
            enabled=True,
            latest_version=latest_version,
            latest_commit=None,
            update_available=True,
            release_url=COMMITS_HTML_URL,
        )

    latest_commit: str | None = None
    release_url = COMMITS_HTML_URL
    update_available = False
    if current_commit:
        commit_status, _, commit_body = await _bounded_get(
            active_client,
            COMMITS_MAIN_URL,
            {
                "Accept": "application/vnd.github.sha",
                "User-Agent": USER_AGENT,
            },
        )
        if commit_status in (403, 429):
            return _base_payload(
                status="rate_limited",
                current_version=current_version,
                current_commit=current_commit,
                enabled=True,
                latest_version=latest_version,
                latest_commit=None,
                update_available=False,
                release_url=COMMITS_HTML_URL,
            )
        if commit_status == 200:
            raw_sha, commit_url = _parse_commit_response(commit_body)
            release_url = commit_url or COMMITS_HTML_URL
            if raw_sha:
                latest_commit = raw_sha[:7]
                update_available = latest_commit != current_commit

    return _base_payload(
        status="update_available" if update_available else "up_to_date",
        current_version=current_version,
        current_commit=current_commit,
        enabled=True,
        latest_version=latest_version,
        latest_commit=latest_commit,
        update_available=update_available,
        release_url=release_url,
    )


def _parse_commit_response(commit_body: bytes) -> tuple[str, str | None]:
    """Parse either plain GitHub SHA response (vnd.github.sha) or JSON commit payload."""
    text = commit_body.decode("utf-8").strip()
    if not text:
        return "", None
    if text.startswith("{"):
        commit_data = json.loads(text)
        raw_sha = str(commit_data.get("sha") or "").strip()
        commit_url = _sanitize_release_url(commit_data.get("html_url"))
        return raw_sha, commit_url
    return text, None


async def _fallback_commits_main_check(
    *,
    active_client: httpx.AsyncClient,
    current_version: str,
    current_commit: str,
) -> dict[str, Any]:
    commit_status, _, commit_body = await _bounded_get(
        active_client,
        COMMITS_MAIN_URL,
        {
            "Accept": "application/vnd.github.sha",
            "User-Agent": USER_AGENT,
        },
    )
    if commit_status in (403, 429):
        prev = _cache.last_result or {}
        return _base_payload(
            status="rate_limited",
            current_version=current_version,
            current_commit=current_commit,
            enabled=True,
            latest_version=prev.get("latest_version"),
            latest_commit=prev.get("latest_commit"),
            update_available=False,
            release_url=prev.get("release_url"),
        )
    if commit_status != 200:
        return _base_payload(
            status="offline",
            current_version=current_version,
            current_commit=current_commit,
            enabled=True,
        )

    raw_sha, commit_url = _parse_commit_response(commit_body)
    latest_commit = raw_sha[:7] if raw_sha else None
    release_url = commit_url or COMMITS_HTML_URL
    update_available = bool(current_commit and latest_commit and latest_commit != current_commit)

    return _base_payload(
        status="update_available" if update_available else "up_to_date",
        current_version=current_version,
        current_commit=current_commit,
        enabled=True,
        latest_version=current_version,
        latest_commit=latest_commit,
        update_available=update_available,
        release_url=release_url,
    )
