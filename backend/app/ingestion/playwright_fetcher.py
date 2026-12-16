"""Layer 2 headless Chromium fetcher routed through SsrfValidatingProxy."""

from __future__ import annotations

import asyncio
from contextlib import suppress
from typing import Any

from app.ingestion.ssrf_proxy import SsrfValidatingProxy
from app.ingestion.url_guard import DEFAULT_USER_AGENT, validate_public_url

BLOCKED_RESOURCE_TYPES = frozenset({"image", "media", "font", "stylesheet"})

CHROMIUM_HOST_RESOLVER_RULES = (
    "MAP localhost ~NOTFOUND, "
    "MAP db ~NOTFOUND, "
    "MAP phoenix ~NOTFOUND, "
    "MAP backend ~NOTFOUND, "
    "MAP frontend ~NOTFOUND, "
    "MAP host.docker.internal ~NOTFOUND"
)


async def _handle_route(route: Any) -> None:
    request = route.request
    req_url = str(request.url).lower()
    if not req_url.startswith(("http://", "https://")):
        await route.abort("blockedbyclient")
        return
    if request.resource_type in BLOCKED_RESOURCE_TYPES:
        await route.abort()
        return
    await route.continue_()


async def fetch_rendered_html(
    url: str,
    timeout_ms: int = 20_000,
) -> tuple[str, int, str]:
    """Render a JS-heavy job page via Playwright Chromium guarded by SsrfValidatingProxy."""
    validated_url, _ = await asyncio.to_thread(validate_public_url, url)

    from playwright.async_api import async_playwright

    async with SsrfValidatingProxy() as proxy, async_playwright() as pw:
        browser = await pw.chromium.launch(
            headless=True,
            proxy={"server": proxy.proxy_url},
            args=[
                "--no-sandbox",
                "--disable-dev-shm-usage",
                f"--host-resolver-rules={CHROMIUM_HOST_RESOLVER_RULES}",
            ],
        )
        try:
            context = await browser.new_context(
                user_agent=DEFAULT_USER_AGENT,
                viewport={"width": 1280, "height": 800},
                java_script_enabled=True,
            )
            page = await context.new_page()
            await page.route("**/*", _handle_route)
            response = await page.goto(
                validated_url,
                wait_until="domcontentloaded",
                timeout=timeout_ms,
            )
            with suppress(Exception):
                await page.wait_for_load_state("networkidle", timeout=min(3_000, timeout_ms))

            final_url = page.url or validated_url
            status_code = response.status if response is not None else 200
            rendered_html = await page.content()
            return final_url, status_code, rendered_html
        finally:
            await browser.close()
