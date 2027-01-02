"""Automated version parity, security hardening, and public-repo governance tests."""

from __future__ import annotations

import json
import re
import socket
import subprocess
import tomllib
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import DEFAULT_APP_VERSION
from app.main import create_app
from app.observability.logging import redact_string
from app.observability.middleware import is_allowed_origin
from app.system.version_check import EXTENSION_LATEST_VERSION

REPO_ROOT = Path(__file__).resolve().parents[2]
EVENT_ATTR_RE = re.compile(r"^on[a-z]+$", re.IGNORECASE)
REL_LINK_RE = re.compile(r"\]\(((?:\./|\.\./)[^)#\s]+)")


@pytest.mark.eval
def test_app_version_parity_across_manifests_and_docker() -> None:
    """Every App version manifest, Dockerfile arg, Compose default, and fallback must match."""
    canonical = (REPO_ROOT / "VERSION").read_text(encoding="utf-8").splitlines()[0].strip()
    assert re.match(r"^\d+\.\d+\.\d+$", canonical), f"Invalid VERSION: {canonical!r}"

    pyproject = tomllib.loads((REPO_ROOT / "backend/pyproject.toml").read_text(encoding="utf-8"))
    assert pyproject["project"]["version"] == canonical
    assert pyproject["project"].get("license") == "MIT"

    package_json = json.loads((REPO_ROOT / "frontend/package.json").read_text(encoding="utf-8"))
    assert package_json["version"] == canonical
    assert package_json.get("license") == "MIT"

    compose_txt = (REPO_ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert f"APP_VERSION:-{canonical}" in compose_txt

    dockerfile_txt = (REPO_ROOT / "backend/Dockerfile").read_text(encoding="utf-8")
    assert f"ARG APP_VERSION={canonical}" in dockerfile_txt

    assert canonical == DEFAULT_APP_VERSION

    for rel in (
        "frontend/src/components/profile-setup-drawer.tsx",
        "frontend/src/components/status-dashboard.tsx",
    ):
        txt = (REPO_ROOT / rel).read_text(encoding="utf-8")
        assert f'"v{canonical}"' in txt, f"{rel} fallback version drifted from v{canonical}"


@pytest.mark.eval
def test_extension_version_parity_across_prod_dev_and_app() -> None:
    """Extension version is tracked independently from App VERSION; sync Prod, Dev, and app refs."""
    prod_manifest = json.loads((REPO_ROOT / "extension/manifest.json").read_text(encoding="utf-8"))
    dev_manifest = json.loads(
        (REPO_ROOT / "extension-development/manifest.json").read_text(encoding="utf-8")
    )
    ext_version = prod_manifest["version"]
    assert dev_manifest["version"] == ext_version
    assert ext_version == EXTENSION_LATEST_VERSION

    for rel in (
        "extension/localhost_bridge.js",
        "extension-development/localhost_bridge.js",
        "frontend/src/app/addon/page.tsx",
        "frontend/src/components/notifications-popover.tsx",
    ):
        txt = (REPO_ROOT / rel).read_text(encoding="utf-8")
        assert f'"{ext_version}"' in txt, f"{rel} extension version drifted from {ext_version}"


@pytest.mark.eval
def test_required_public_legal_and_lockfile_artifacts_exist() -> None:
    """All mandatory public-repo legal, bilingual doc, and lockfile artifacts must exist."""
    required_files = (
        "LICENSE",
        "LEGAL_NOTICE.md",
        "LEGAL_NOTICE.pt-BR.md",
        "THIRD_PARTY_NOTICES.md",
        "CONTRIBUTING.md",
        "SECURITY.md",
        "CHANGELOG.md",
        "CHANGELOG.pt-BR.md",
        "README.md",
        "README.pt-BR.md",
        "extension/README.md",
        "extension/README.pt-BR.md",
        "extension/CHANGELOG.md",
        "extension/CHANGELOG.pt-BR.md",
        "extension-development/README.md",
        "extension-development/CHANGELOG.md",
        "backend/uv.lock",
        "frontend/pnpm-lock.yaml",
    )
    for rel in required_files:
        assert (REPO_ROOT / rel).is_file(), f"Required public artifact missing: {rel}"

    crosslink_pairs = (
        ("README.md", "[English](./README.md)", "[Português](./README.pt-BR.md)"),
        ("README.pt-BR.md", "[English](./README.md)", "[Português](./README.pt-BR.md)"),
        ("CHANGELOG.md", "[English](./CHANGELOG.md)", "[Português](./CHANGELOG.pt-BR.md)"),
        ("CHANGELOG.pt-BR.md", "[English](./CHANGELOG.md)", "[Português](./CHANGELOG.pt-BR.md)"),
        (
            "LEGAL_NOTICE.md",
            "[English](./LEGAL_NOTICE.md)",
            "[Português](./LEGAL_NOTICE.pt-BR.md)",
        ),
        (
            "LEGAL_NOTICE.pt-BR.md",
            "[English](./LEGAL_NOTICE.md)",
            "[Português](./LEGAL_NOTICE.pt-BR.md)",
        ),
        (
            "extension/README.md",
            "[English](./README.md)",
            "[Português](./README.pt-BR.md)",
        ),
        (
            "extension/README.pt-BR.md",
            "[English](./README.md)",
            "[Português](./README.pt-BR.md)",
        ),
        (
            "extension/CHANGELOG.md",
            "[English](./CHANGELOG.md)",
            "[Português](./CHANGELOG.pt-BR.md)",
        ),
        (
            "extension/CHANGELOG.pt-BR.md",
            "[English](./CHANGELOG.md)",
            "[Português](./CHANGELOG.pt-BR.md)",
        ),
    )
    for rel, en_link, pt_link in crosslink_pairs:
        first_line = (REPO_ROOT / rel).read_text(encoding="utf-8").splitlines()[0]
        assert en_link in first_line and pt_link in first_line, (
            f"{rel} missing bilingual cross-links on line 1"
        )


@pytest.mark.eval
def test_public_markdown_links_and_svg_safety() -> None:
    """Public docs must have zero broken relative links and SVGs must contain zero XSS."""
    docs = (
        "README.md",
        "README.pt-BR.md",
        "CHANGELOG.md",
        "CHANGELOG.pt-BR.md",
        "LEGAL_NOTICE.md",
        "LEGAL_NOTICE.pt-BR.md",
        "CONTRIBUTING.md",
        "SECURITY.md",
        "THIRD_PARTY_NOTICES.md",
        "extension/README.md",
        "extension/README.pt-BR.md",
        "extension/CHANGELOG.md",
        "extension/CHANGELOG.pt-BR.md",
        "extension-development/README.md",
        "extension-development/CHANGELOG.md",
    )
    for rel in docs:
        doc_path = REPO_ROOT / rel
        content = doc_path.read_text(encoding="utf-8")
        for target in REL_LINK_RE.findall(content):
            resolved = (doc_path.parent / target).resolve()
            assert resolved.exists(), f"Broken relative link in {rel}: {target}"

    svgs = [
        *sorted((REPO_ROOT / "docs/assets").glob("*.svg")),
        REPO_ROOT / "frontend/src/app/icon.svg",
    ]
    assert svgs, "Expected SVG assets"
    for svg in svgs:
        raw = svg.read_text(encoding="utf-8")
        root = ET.fromstring(raw)
        lowered = raw.lower()
        assert "<script" not in lowered and "javascript:" not in lowered
        assert "data:text/html" not in lowered
        for elem in root.iter():
            for attr_name in elem.attrib:
                local = attr_name.split("}", 1)[-1]
                assert not EVENT_ATTR_RE.match(local), f"Inline event handler in {svg}: {local}"


@pytest.mark.eval
def test_docker_compose_defaults_to_loopback_binding() -> None:
    """Local-first Docker Compose files must default exposed ports to 127.0.0.1."""
    prod_compose = (REPO_ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert "${BIND_HOST:-127.0.0.1}:${BACKEND_PORT:-8000}:8000" in prod_compose
    assert "${BIND_HOST:-127.0.0.1}:${FRONTEND_PORT:-3000}:3000" in prod_compose

    dev_compose = (REPO_ROOT / "docker-compose.development.yml").read_text(encoding="utf-8")
    assert "${BIND_HOST:-127.0.0.1}:${BACKEND_DEV_PORT:-8001}:8000" in dev_compose
    assert "${BIND_HOST:-127.0.0.1}:${FRONTEND_DEV_PORT:-3001}:3000" in dev_compose
    assert "FRONTEND_PORT: ${FRONTEND_DEV_PORT:-3001}" in dev_compose
    assert "BACKEND_PORT: ${BACKEND_DEV_PORT:-8001}" in dev_compose


@pytest.mark.eval
def test_dynamic_origin_csrf_and_port_helper_scripts(monkeypatch: pytest.MonkeyPatch) -> None:
    """Dynamic port env overrides allow loopback origins and port helper shifts busy ports."""
    assert is_allowed_origin("http://localhost:3007") is False
    monkeypatch.setenv("FRONTEND_PORT", "3007")
    monkeypatch.setenv("BACKEND_PORT", "8007")
    assert is_allowed_origin("http://localhost:3007") is True
    assert is_allowed_origin("http://127.0.0.1:3007") is True
    assert is_allowed_origin("http://localhost:8007") is True
    assert is_allowed_origin("https://evil.example.com:3007") is False

    monkeypatch.setenv("FRONTEND_PORT", "not-a-port")
    assert is_allowed_origin("http://localhost:3007") is False

    for script_rel in (
        "scripts/_port_helper.sh",
        "scripts/start.sh",
        "scripts/development.sh",
        "scripts/update.sh",
    ):
        script_path = REPO_ROOT / script_rel
        assert script_path.is_file(), f"Missing script: {script_rel}"
        syntax = subprocess.run(
            ["bash", "-n", str(script_path)],
            capture_output=True,
            text=True,
            check=False,
        )
        assert syntax.returncode == 0, f"bash -n failed for {script_rel}: {syntax.stderr}"

    for ps_rel in (
        "scripts/_port_helper.ps1",
        "scripts/start.ps1",
        "scripts/development.ps1",
        "scripts/update.ps1",
    ):
        assert (REPO_ROOT / ps_rel).is_file(), f"Missing PowerShell script: {ps_rel}"

    # Live socket test: occupy an ephemeral port and verify cg_resolve_port shifts to a free port.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as busy_sock:
        busy_sock.bind(("127.0.0.1", 0))
        busy_sock.listen(1)
        busy_port = busy_sock.getsockname()[1]

        helper_path = REPO_ROOT / "scripts/_port_helper.sh"
        probe_cmd = (
            f'source "{helper_path}" && '
            f'cg_resolve_port "frontend" 3000 {busy_port} "127.0.0.1" 20 "" false'
        )
        res = subprocess.run(
            ["bash", "-c", probe_cmd],
            capture_output=True,
            text=True,
            check=False,
        )
        assert res.returncode == 0, f"cg_resolve_port failed: {res.stderr}"
        resolved = int(res.stdout.strip())
        assert resolved > busy_port and resolved <= busy_port + 20
        assert f"Port {busy_port} (frontend) is already in use" in res.stderr


@pytest.mark.eval
def test_origin_csrf_guard_and_github_pat_redaction() -> None:
    """Mutating API routes reject foreign web Origins and logs redact GitHub fine-grained PATs."""
    assert is_allowed_origin(None) is True
    assert is_allowed_origin("http://localhost:3000") is True
    assert is_allowed_origin("http://127.0.0.1:3001") is True
    assert is_allowed_origin("chrome-extension://abcdefghijklmnop") is True
    assert is_allowed_origin("https://evil.example.com") is False

    app = create_app()
    client = TestClient(app)

    blocked = client.post(
        "/api/v1/vault/lock",
        headers={"Origin": "https://evil.example.com"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"] == "forbidden_origin"

    allowed_get = client.get(
        "/api/v1/health",
        headers={"Origin": "https://evil.example.com"},
    )
    assert allowed_get.status_code == 200

    synthetic_pat = "github_" + "pat_" + ("11TEST0123456789" * 2)
    synthetic_oauth = "gh" + "o_" + ("1234567890abcdef" * 2)
    redacted = redact_string(f"token={synthetic_pat} and {synthetic_oauth}")
    assert "github_pat_" not in redacted
    assert "gho_" not in redacted
    assert "[REDACTED]" in redacted
