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


def test_extension_assets_exist_and_contain_no_remote_urls() -> None:
    """Popup HTML/CSS/JS must exist locally and reference zero remote URLs."""
    required_files = ("popup.html", "popup.css", "popup.js", "README.md")
    for filename in required_files:
        assert (EXTENSION_DIR / filename).is_file(), f"extension/{filename} is missing"

    for asset in ("popup.html", "popup.css", "popup.js"):
        content = (EXTENSION_DIR / asset).read_text(encoding="utf-8")
        found_urls = URL_PATTERN.findall(content)
        disallowed = [
            url for url in found_urls if not url.lower().startswith(LOCALHOST_URL_PREFIXES)
        ]
        assert not disallowed, f"Remote URL(s) found in extension/{asset}: {disallowed}"
