"""Security and structure validation for the local Manifest V3 browser extension."""

from __future__ import annotations

import json
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
EXTENSION_DIR = REPO_ROOT / "extension"
ALLOWED_PERMISSIONS = {"activeTab", "scripting"}
ALLOWED_HOST_PERMISSIONS = {
    "http://localhost:3000/*",
    "http://127.0.0.1:3000/*",
}
URL_PATTERN = re.compile(r"https?://[^\s'\"<>]+", re.IGNORECASE)
LOCALHOST_URL_PREFIXES = (
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
REQUIRED_ICON_SIZES = {"16", "32", "48", "128"}


def _assert_no_remote_urls(asset_path: Path) -> None:
    content = asset_path.read_text(encoding="utf-8")
    found_urls = URL_PATTERN.findall(content)
    disallowed = [url for url in found_urls if not url.lower().startswith(LOCALHOST_URL_PREFIXES)]
    assert not disallowed, (
        f"Remote URL(s) found in {asset_path.relative_to(REPO_ROOT)}: {disallowed}"
    )


def _assert_no_inner_html(asset_path: Path) -> None:
    content = asset_path.read_text(encoding="utf-8")
    assert "innerHTML" not in content, (
        f"Disallowed innerHTML usage found in {asset_path.relative_to(REPO_ROOT)}"
    )


def _assert_valid_icon_map(icon_map: object, label: str) -> None:
    assert isinstance(icon_map, dict) and icon_map, f"{label} must be a non-empty icon map"
    assert set(icon_map.keys()) >= REQUIRED_ICON_SIZES, (
        f"{label} missing required sizes: {REQUIRED_ICON_SIZES - set(icon_map.keys())}"
    )
    for size, rel_path in icon_map.items():
        assert isinstance(rel_path, str) and rel_path, f"{label}[{size}] must be a relative path"
        icon_file = (EXTENSION_DIR / rel_path).resolve()
        assert icon_file.is_relative_to(EXTENSION_DIR.resolve()), (
            f"{label}[{size}] escapes extension directory: {rel_path}"
        )
        assert icon_file.is_file(), f"Missing icon file for {label}[{size}]: {rel_path}"
        header = icon_file.read_bytes()[:8]
        assert header == PNG_MAGIC, f"Invalid PNG magic bytes in {rel_path}"


def test_extension_manifest_v3_least_privilege() -> None:
    """Manifest must be V3, least-privilege, and strictly scoped to localhost:3000."""
    manifest_path = EXTENSION_DIR / "manifest.json"
    assert manifest_path.is_file(), "extension/manifest.json is missing"

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest.get("manifest_version") == 3

    permissions = set(manifest.get("permissions", []))
    assert permissions, "permissions must not be empty"
    assert permissions <= ALLOWED_PERMISSIONS, (
        f"Unexpected permissions requested: {permissions - ALLOWED_PERMISSIONS}"
    )

    host_permissions = set(manifest.get("host_permissions", []))
    assert host_permissions, "host_permissions must not be empty"
    assert host_permissions <= ALLOWED_HOST_PERMISSIONS, (
        f"Unexpected host_permissions requested: {host_permissions - ALLOWED_HOST_PERMISSIONS}"
    )
    assert "<all_urls>" not in host_permissions
    assert "<all_urls>" not in permissions

    action = manifest.get("action", {})
    assert action.get("default_popup") == "popup.html"
    _assert_valid_icon_map(manifest.get("icons"), "manifest.icons")
    _assert_valid_icon_map(action.get("default_icon"), "action.default_icon")


def test_extension_content_scripts_localhost_only() -> None:
    """Any content_scripts must strictly target localhost:3000 and exist locally."""
    manifest = json.loads((EXTENSION_DIR / "manifest.json").read_text(encoding="utf-8"))
    content_scripts = manifest.get("content_scripts", [])
    assert isinstance(content_scripts, list) and content_scripts, (
        "content_scripts must declare the localhost version bridge"
    )

    for idx, entry in enumerate(content_scripts):
        assert isinstance(entry, dict), f"content_scripts[{idx}] must be an object"
        matches = set(entry.get("matches", []))
        assert matches, f"content_scripts[{idx}].matches must not be empty"
        assert matches <= ALLOWED_HOST_PERMISSIONS, (
            f"Non-localhost content_scripts[{idx}].matches: {matches - ALLOWED_HOST_PERMISSIONS}"
        )
        assert "<all_urls>" not in matches

        js_files = entry.get("js", [])
        assert isinstance(js_files, list) and js_files, (
            f"content_scripts[{idx}].js must not be empty"
        )
        for rel_js in js_files:
            script_path = (EXTENSION_DIR / rel_js).resolve()
            assert script_path.is_relative_to(EXTENSION_DIR.resolve()), (
                f"content_scripts[{idx}] script escapes extension directory: {rel_js}"
            )
            assert script_path.is_file(), f"Missing content script: extension/{rel_js}"
            _assert_no_remote_urls(script_path)
            _assert_no_inner_html(script_path)


def test_extension_assets_exist_and_contain_no_remote_urls_or_inner_html() -> None:
    """Popup and bridge assets must exist locally with zero remote URLs and zero innerHTML."""
    required_files = (
        "popup.html",
        "popup.css",
        "popup.js",
        "localhost_bridge.js",
        "background.js",
        "README.md",
    )
    for filename in required_files:
        assert (EXTENSION_DIR / filename).is_file(), f"extension/{filename} is missing"

    for asset in ("popup.html", "popup.css", "popup.js", "localhost_bridge.js", "background.js"):
        _assert_no_remote_urls(EXTENSION_DIR / asset)

    for asset in ("popup.html", "popup.js", "localhost_bridge.js", "background.js"):
        _assert_no_inner_html(EXTENSION_DIR / asset)
