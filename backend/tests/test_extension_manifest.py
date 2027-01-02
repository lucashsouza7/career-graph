"""Security and structure validation for local Manifest V3 browser extensions (prod & dev)."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
ALLOWED_PERMISSIONS = {"activeTab", "scripting"}
URL_PATTERN = re.compile(r"https?://[^\s'\"<>]+", re.IGNORECASE)
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
REQUIRED_ICON_SIZES = {"16", "32", "48", "128"}

LOCALHOST_HOST_PERMISSIONS = {"http://localhost/*", "http://127.0.0.1/*"}
LOCALHOST_URL_PREFIXES = ("http://localhost", "http://127.0.0.1")

EXTENSION_TARGETS = (
    pytest.param(
        REPO_ROOT / "extension",
        LOCALHOST_HOST_PERMISSIONS,
        LOCALHOST_URL_PREFIXES,
        "production",
        3000,
        id="extension-prod",
    ),
    pytest.param(
        REPO_ROOT / "extension-development",
        LOCALHOST_HOST_PERMISSIONS,
        LOCALHOST_URL_PREFIXES,
        "development",
        3001,
        id="extension-development",
    ),
)


def _assert_no_remote_urls(asset_path: Path, allowed_prefixes: tuple[str, ...]) -> None:
    content = asset_path.read_text(encoding="utf-8")
    found_urls = URL_PATTERN.findall(content)
    disallowed = [url for url in found_urls if not url.lower().startswith(allowed_prefixes)]
    assert not disallowed, (
        f"Remote URL(s) found in {asset_path.relative_to(REPO_ROOT)}: {disallowed}"
    )


def _assert_no_inner_html(asset_path: Path) -> None:
    content = asset_path.read_text(encoding="utf-8")
    assert "innerHTML" not in content, (
        f"Disallowed innerHTML usage found in {asset_path.relative_to(REPO_ROOT)}"
    )


def _assert_valid_icon_map(extension_dir: Path, icon_map: object, label: str) -> None:
    assert isinstance(icon_map, dict) and icon_map, f"{label} must be a non-empty icon map"
    assert set(icon_map.keys()) >= REQUIRED_ICON_SIZES, (
        f"{label} missing required sizes: {REQUIRED_ICON_SIZES - set(icon_map.keys())}"
    )
    for size, rel_path in icon_map.items():
        assert isinstance(rel_path, str) and rel_path, f"{label}[{size}] must be a relative path"
        icon_file = (extension_dir / rel_path).resolve()
        assert icon_file.is_relative_to(extension_dir.resolve()), (
            f"{label}[{size}] escapes extension directory: {rel_path}"
        )
        assert icon_file.is_file(), f"Missing icon file for {label}[{size}]: {rel_path}"
        header = icon_file.read_bytes()[:8]
        assert header == PNG_MAGIC, f"Invalid PNG magic bytes in {rel_path}"


@pytest.mark.parametrize(
    (
        "extension_dir",
        "allowed_host_permissions",
        "_allowed_prefixes",
        "_target_env",
        "_default_port",
    ),
    EXTENSION_TARGETS,
)
def test_extension_manifest_v3_least_privilege(
    extension_dir: Path,
    allowed_host_permissions: set[str],
    _allowed_prefixes: tuple[str, ...],
    _target_env: str,
    _default_port: int,
) -> None:
    """Manifest must be V3, least-privilege, and strictly scoped to its local origin."""
    manifest_path = extension_dir / "manifest.json"
    assert manifest_path.is_file(), f"{extension_dir.name}/manifest.json is missing"

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest.get("manifest_version") == 3

    permissions = set(manifest.get("permissions", []))
    assert permissions, "permissions must not be empty"
    assert permissions <= ALLOWED_PERMISSIONS, (
        f"Unexpected permissions requested: {permissions - ALLOWED_PERMISSIONS}"
    )

    host_permissions = set(manifest.get("host_permissions", []))
    assert host_permissions, "host_permissions must not be empty"
    assert host_permissions <= allowed_host_permissions, (
        f"Unexpected host_permissions requested: {host_permissions - allowed_host_permissions}"
    )
    assert "<all_urls>" not in host_permissions
    assert "<all_urls>" not in permissions

    action = manifest.get("action", {})
    assert action.get("default_popup") == "popup.html"
    _assert_valid_icon_map(extension_dir, manifest.get("icons"), "manifest.icons")
    _assert_valid_icon_map(extension_dir, action.get("default_icon"), "action.default_icon")


@pytest.mark.parametrize(
    (
        "extension_dir",
        "allowed_host_permissions",
        "allowed_prefixes",
        "_target_env",
        "_default_port",
    ),
    EXTENSION_TARGETS,
)
def test_extension_content_scripts_localhost_only(
    extension_dir: Path,
    allowed_host_permissions: set[str],
    allowed_prefixes: tuple[str, ...],
    _target_env: str,
    _default_port: int,
) -> None:
    """Any content_scripts must strictly target the allowed local origin and exist locally."""
    manifest = json.loads((extension_dir / "manifest.json").read_text(encoding="utf-8"))
    content_scripts = manifest.get("content_scripts", [])
    assert isinstance(content_scripts, list) and content_scripts, (
        "content_scripts must declare the localhost version bridge"
    )

    for idx, entry in enumerate(content_scripts):
        assert isinstance(entry, dict), f"content_scripts[{idx}] must be an object"
        matches = set(entry.get("matches", []))
        assert matches, f"content_scripts[{idx}].matches must not be empty"
        assert matches <= allowed_host_permissions, (
            f"Non-localhost content_scripts[{idx}].matches: {matches - allowed_host_permissions}"
        )
        assert "<all_urls>" not in matches

        js_files = entry.get("js", [])
        assert isinstance(js_files, list) and js_files, (
            f"content_scripts[{idx}].js must not be empty"
        )
        for rel_js in js_files:
            script_path = (extension_dir / rel_js).resolve()
            assert script_path.is_relative_to(extension_dir.resolve()), (
                f"content_scripts[{idx}] script escapes extension directory: {rel_js}"
            )
            assert script_path.is_file(), f"Missing content script: {extension_dir.name}/{rel_js}"
            _assert_no_remote_urls(script_path, allowed_prefixes)
            _assert_no_inner_html(script_path)


@pytest.mark.parametrize(
    (
        "extension_dir",
        "_allowed_host_permissions",
        "allowed_prefixes",
        "target_env",
        "default_port",
    ),
    EXTENSION_TARGETS,
)
def test_extension_assets_exist_and_contain_no_remote_urls_or_inner_html(
    extension_dir: Path,
    _allowed_host_permissions: set[str],
    allowed_prefixes: tuple[str, ...],
    target_env: str,
    default_port: int,
) -> None:
    """Extension assets must stay local with zero remote URLs, zero innerHTML, and dynamic ports."""
    required_files = (
        "popup.html",
        "popup.css",
        "popup.js",
        "localhost_bridge.js",
        "background.js",
        "README.md",
    )
    for filename in required_files:
        assert (extension_dir / filename).is_file(), f"{extension_dir.name}/{filename} is missing"

    for asset in ("popup.html", "popup.css", "popup.js", "localhost_bridge.js", "background.js"):
        _assert_no_remote_urls(extension_dir / asset, allowed_prefixes)

    for asset in ("popup.html", "popup.js", "localhost_bridge.js", "background.js"):
        _assert_no_inner_html(extension_dir / asset)

    popup_js = (extension_dir / "popup.js").read_text(encoding="utf-8")
    assert f'const TARGET_ENV = "{target_env}";' in popup_js
    assert f"const DEFAULT_PORT = {default_port};" in popup_js
    assert "discoverActivePort" in popup_js
    assert "/api/backend/api/v1/health" in popup_js
