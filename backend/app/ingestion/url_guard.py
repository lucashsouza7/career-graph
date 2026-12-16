"""Layer 0 SSRF guard, DNS validation, and safe manual redirect fetcher."""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import SplitResult, parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

import httpx

MAX_URL_LENGTH = 2048
MAX_REDIRECT_HOPS = 10
MAX_RESPONSE_BYTES = 5 * 1024 * 1024
DEFAULT_TIMEOUT_SECONDS = 15.0

ALLOWED_SCHEMES = frozenset({"http", "https"})
REDIRECT_STATUS_CODES = frozenset({301, 302, 303, 307, 308})

BLOCKED_HOSTNAMES = frozenset(
    {
        "localhost",
        "localhost.localdomain",
        "db",
        "phoenix",
        "backend",
        "frontend",
        "host.docker.internal",
        "gateway.docker.internal",
        "metadata.google.internal",
    }
)
BLOCKED_HOST_SUFFIXES = (".local", ".internal", ".localhost")

TRACKING_QUERY_PARAMS = frozenset(
    {
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_term",
        "utm_content",
        "fbclid",
        "gclid",
    }
)

DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36 CareerGraph/1.0"
)


class InvalidUrlError(ValueError):
    """Raised when a supplied job URL is malformed, unsupported, or oversized."""


class SsrfBlockedError(ValueError):
    """Raised when a URL or redirect target resolves to a private or internal host."""


@dataclass(frozen=True)
class SafeFetchResponse:
    """Validated HTTP response returned by safe_fetch_with_redirects."""

    final_url: str
    status_code: int
    headers: dict[str, str]
    body: bytes
    content_type: str


def is_ip_public(ip_str: str) -> bool:
    """Return True only if the IPv4/IPv6 address is strictly globally routable."""
    cleaned = ip_str.split("%", 1)[0]
    try:
        addr = ipaddress.ip_address(cleaned)
    except ValueError:
        return False

    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped

    return bool(
        addr.is_global
        and not addr.is_private
        and not addr.is_loopback
        and not addr.is_link_local
        and not addr.is_multicast
        and not addr.is_reserved
        and not addr.is_unspecified
    )


def _check_hostname_policy(hostname: str) -> None:
    normalized = hostname.lower().rstrip(".")
    if not normalized:
        raise InvalidUrlError("Please provide a valid public job URL.")
    if normalized in BLOCKED_HOSTNAMES or normalized.endswith(BLOCKED_HOST_SUFFIXES):
        raise SsrfBlockedError("Access to local or internal network addresses is not allowed.")


def _normalize_url(parsed: SplitResult) -> str:
    scheme = parsed.scheme.lower()
    hostname = (parsed.hostname or "").lower()
    host_part = f"[{hostname}]" if ":" in hostname and not hostname.startswith("[") else hostname

    port = parsed.port
    default_port = 80 if scheme == "http" else 443
    netloc = f"{host_part}:{port}" if port is not None and port != default_port else host_part

    filtered_query = [
        (key, value)
        for key, value in parse_qsl(parsed.query, keep_blank_values=True)
        if key.lower() not in TRACKING_QUERY_PARAMS
    ]
    query_str = urlencode(filtered_query, doseq=True)
    path = parsed.path or "/"
    return urlunsplit((scheme, netloc, path, query_str, ""))


def validate_public_url(url: str) -> tuple[str, list[str]]:
    """Validate URL syntax, scheme, hostname policy, and public DNS resolution."""
    raw = url.strip()
    if not raw:
        raise InvalidUrlError("Please provide a public job URL.")
    if len(raw) > MAX_URL_LENGTH:
        raise InvalidUrlError(f"Job URL exceeds the maximum length of {MAX_URL_LENGTH} characters.")
    if any(ch.isspace() or ord(ch) < 32 for ch in raw):
        raise InvalidUrlError("Job URL contains invalid whitespace or control characters.")

    parsed = urlsplit(raw)
    scheme = parsed.scheme.lower()
    if scheme not in ALLOWED_SCHEMES:
        raise InvalidUrlError("Only public http and https job URLs are supported.")

    if parsed.username is not None or parsed.password is not None:
        raise InvalidUrlError("Job URLs must not contain embedded credentials.")

    hostname = parsed.hostname
    if not hostname:
        raise InvalidUrlError("Please provide a valid public job URL with a domain name.")

    try:
        port = parsed.port or (443 if scheme == "https" else 80)
    except ValueError as exc:
        raise InvalidUrlError("Job URL contains an invalid port number.") from exc

    _check_hostname_policy(hostname)
    normalized_url = _normalize_url(parsed)

    # Direct IP literal check before DNS lookup
    try:
        literal_ip = ipaddress.ip_address(hostname.split("%", 1)[0])
    except ValueError:
        literal_ip = None

    if literal_ip is not None:
        if not is_ip_public(str(literal_ip)):
            raise SsrfBlockedError("Access to private or loopback IP addresses is not allowed.")
        return normalized_url, [str(literal_ip)]

    try:
        addr_infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise InvalidUrlError(
            "Could not resolve the job URL domain. Check the link and try again."
        ) from exc

    resolved_ips: list[str] = []
    for info in addr_infos:
        sockaddr = info[4]
        if not sockaddr:
            continue
        ip_str = str(sockaddr[0]).split("%", 1)[0]
        if ip_str not in resolved_ips:
            resolved_ips.append(ip_str)

    if not resolved_ips:
        raise InvalidUrlError("Could not resolve a public address for this job URL.")

    for ip_str in resolved_ips:
        if not is_ip_public(ip_str):
            raise SsrfBlockedError(
                "This job link resolves to a private or restricted network address."
            )

    return normalized_url, resolved_ips


async def safe_fetch_with_redirects(
    url: str,
    *,
    headers: dict[str, str] | None = None,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    max_redirects: int = MAX_REDIRECT_HOPS,
    max_bytes: int = MAX_RESPONSE_BYTES,
    client: httpx.AsyncClient | None = None,
) -> SafeFetchResponse:
    """Fetch a public URL with manual redirect validation and a strict 5 MB body cap."""
    current_url, _ = await asyncio.to_thread(validate_public_url, url)

    req_headers = {
        "User-Agent": DEFAULT_USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9,pt-BR;q=0.8",
    }
    if headers:
        req_headers.update(headers)

    owns_client = client is None
    active_client = client or httpx.AsyncClient(
        follow_redirects=False,
        timeout=httpx.Timeout(timeout),
    )

    try:
        for _ in range(max_redirects + 1):
            async with active_client.stream("GET", current_url, headers=req_headers) as response:
                location = response.headers.get("location")
                if response.status_code in REDIRECT_STATUS_CODES and location:
                    next_raw = urljoin(current_url, location)
                    current_url, _ = await asyncio.to_thread(validate_public_url, next_raw)
                    continue

                buf = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(buf) + len(chunk) > max_bytes:
                        raise InvalidUrlError(
                            "The job page is too large to read automatically (over 5 MB)."
                        )
                    buf.extend(chunk)

                lower_headers = {k.lower(): v for k, v in response.headers.items()}
                return SafeFetchResponse(
                    final_url=current_url,
                    status_code=response.status_code,
                    headers=lower_headers,
                    body=bytes(buf),
                    content_type=lower_headers.get("content-type", ""),
                )

        raise InvalidUrlError("The job link redirected too many times.")
    finally:
        if owns_client:
            await active_client.aclose()
