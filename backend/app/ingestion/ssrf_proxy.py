"""In-process stdlib loopback validating HTTP/CONNECT proxy for Playwright SSRF protection."""

from __future__ import annotations

import asyncio
import logging
from contextlib import suppress
from types import TracebackType
from urllib.parse import urlsplit

from app.ingestion.url_guard import InvalidUrlError, SsrfBlockedError, validate_public_url
from app.observability.logging import log_event

logger = logging.getLogger("career_graph.ssrf_proxy")

_CONNECT_TIMEOUT = 10.0
_HEADER_LIMIT = 64 * 1024
_PIPE_CHUNK_SIZE = 16 * 1024


def _parse_connect_target(target: str) -> tuple[str, int]:
    raw = target.strip()
    if raw.startswith("["):
        end_bracket = raw.find("]")
        if end_bracket == -1:
            raise InvalidUrlError("Malformed IPv6 CONNECT target.")
        host = raw[1:end_bracket]
        rest = raw[end_bracket + 1 :]
        if not rest.startswith(":"):
            raise InvalidUrlError("Missing port in CONNECT target.")
        port_str = rest[1:]
    else:
        if ":" not in raw:
            raise InvalidUrlError("Missing port in CONNECT target.")
        host, port_str = raw.rsplit(":", 1)

    try:
        port = int(port_str)
    except ValueError as exc:
        raise InvalidUrlError("Invalid port in CONNECT target.") from exc
    if not (1 <= port <= 65535):
        raise InvalidUrlError("Port out of range in CONNECT target.")
    return host, port


async def _pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while True:
            data = await reader.read(_PIPE_CHUNK_SIZE)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except (ConnectionError, OSError, asyncio.CancelledError):
        pass
    finally:
        with suppress(OSError):
            if writer.can_write_eof():
                writer.write_eof()


class SsrfValidatingProxy:
    """Ephemeral loopback proxy that validates DNS once and dials the validated IP directly."""

    def __init__(self) -> None:
        self._server: asyncio.AbstractServer | None = None
        self.port: int = 0

    @property
    def proxy_url(self) -> str:
        """Return the loopback HTTP proxy URL for Playwright."""
        return f"http://127.0.0.1:{self.port}"

    async def start(self) -> None:
        """Bind the validating proxy to 127.0.0.1 on an ephemeral port."""
        self._server = await asyncio.start_server(
            self._handle_client,
            host="127.0.0.1",
            port=0,
        )
        sockets = self._server.sockets
        if not sockets:
            raise RuntimeError("Failed to bind SSRF validating proxy socket.")
        self.port = int(sockets[0].getsockname()[1])

    async def close(self) -> None:
        """Stop the validating proxy server cleanly."""
        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None
            self.port = 0

    async def __aenter__(self) -> SsrfValidatingProxy:
        await self.start()
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        await self.close()

    async def _send_error(
        self,
        writer: asyncio.StreamWriter,
        status_line: str,
        body: str = "",
    ) -> None:
        encoded = body.encode("utf-8")
        payload = (
            f"HTTP/1.1 {status_line}\r\nContent-Length: {len(encoded)}\r\nConnection: close\r\n\r\n"
        ).encode("ascii") + encoded
        with suppress(OSError):
            writer.write(payload)
            await writer.drain()

    async def _handle_client(
        self,
        client_reader: asyncio.StreamReader,
        client_writer: asyncio.StreamWriter,
    ) -> None:
        upstream_writer: asyncio.StreamWriter | None = None
        try:
            raw_head = await asyncio.wait_for(
                client_reader.readuntil(b"\r\n\r\n"),
                timeout=_CONNECT_TIMEOUT,
            )
            if len(raw_head) > _HEADER_LIMIT:
                await self._send_error(client_writer, "431 Request Header Fields Too Large")
                return

            lines = raw_head.decode("latin-1").split("\r\n")
            if not lines or not lines[0]:
                await self._send_error(client_writer, "400 Bad Request")
                return

            parts = lines[0].split(" ")
            if len(parts) < 3:
                await self._send_error(client_writer, "400 Bad Request")
                return

            method, target, version = parts[0].upper(), parts[1], parts[2]
            header_lines = [line for line in lines[1:] if line]

            if method == "CONNECT":
                upstream_writer = await self._handle_connect(target, client_reader, client_writer)
            else:
                upstream_writer = await self._handle_plain_http(
                    method, target, version, header_lines, client_reader, client_writer
                )
        except (TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError, OSError):
            pass
        finally:
            if upstream_writer is not None:
                upstream_writer.close()
                with suppress(OSError):
                    await upstream_writer.wait_closed()
            client_writer.close()
            with suppress(OSError):
                await client_writer.wait_closed()

    async def _handle_connect(
        self,
        target: str,
        client_reader: asyncio.StreamReader,
        client_writer: asyncio.StreamWriter,
    ) -> asyncio.StreamWriter | None:
        try:
            host, port = _parse_connect_target(target)
            host_for_url = f"[{host}]" if ":" in host else host
            _, resolved_ips = await asyncio.to_thread(
                validate_public_url,
                f"https://{host_for_url}:{port}/",
            )
        except (InvalidUrlError, SsrfBlockedError) as exc:
            log_event(
                logger,
                logging.WARNING,
                "jobs.ingest.ssrf_blocked",
                reason=str(exc),
            )
            await self._send_error(client_writer, "403 Forbidden", "Blocked by SSRF policy")
            return None

        try:
            upstream_reader, upstream_writer = await asyncio.wait_for(
                asyncio.open_connection(resolved_ips[0], port),
                timeout=_CONNECT_TIMEOUT,
            )
        except (TimeoutError, OSError):
            await self._send_error(client_writer, "502 Bad Gateway")
            return None

        client_writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        await client_writer.drain()

        await asyncio.gather(
            _pipe(client_reader, upstream_writer),
            _pipe(upstream_reader, client_writer),
            return_exceptions=True,
        )
        return upstream_writer

    async def _handle_plain_http(
        self,
        method: str,
        target: str,
        version: str,
        header_lines: list[str],
        client_reader: asyncio.StreamReader,
        client_writer: asyncio.StreamWriter,
    ) -> asyncio.StreamWriter | None:
        try:
            validated_url, resolved_ips = await asyncio.to_thread(validate_public_url, target)
        except (InvalidUrlError, SsrfBlockedError) as exc:
            log_event(
                logger,
                logging.WARNING,
                "jobs.ingest.ssrf_blocked",
                reason=str(exc),
            )
            await self._send_error(client_writer, "403 Forbidden", "Blocked by SSRF policy")
            return None

        parsed = urlsplit(validated_url)
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        origin_path = parsed.path or "/"
        if parsed.query:
            origin_path = f"{origin_path}?{parsed.query}"

        filtered_headers: list[str] = []
        has_host = False
        for line in header_lines:
            lower = line.lower()
            if lower.startswith(("proxy-connection:", "connection:")):
                continue
            if lower.startswith("host:"):
                has_host = True
            filtered_headers.append(line)

        if not has_host and parsed.netloc:
            filtered_headers.append(f"Host: {parsed.netloc}")
        filtered_headers.append("Connection: close")

        try:
            upstream_reader, upstream_writer = await asyncio.wait_for(
                asyncio.open_connection(resolved_ips[0], port),
                timeout=_CONNECT_TIMEOUT,
            )
        except (TimeoutError, OSError):
            await self._send_error(client_writer, "502 Bad Gateway")
            return None

        request_head = (
            f"{method} {origin_path} {version}\r\n" + "\r\n".join(filtered_headers) + "\r\n\r\n"
        ).encode("latin-1")
        upstream_writer.write(request_head)
        await upstream_writer.drain()

        await asyncio.gather(
            _pipe(client_reader, upstream_writer),
            _pipe(upstream_reader, client_writer),
            return_exceptions=True,
        )
        return upstream_writer
