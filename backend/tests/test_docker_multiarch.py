"""Regression tests guarding multi-arch Docker build safety for the frontend."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_DOCKERFILE = REPO_ROOT / "frontend" / "Dockerfile"
FRONTEND_PACKAGE_JSON = REPO_ROOT / "frontend" / "package.json"
RELEASE_WORKFLOW = REPO_ROOT / ".github" / "workflows" / "release.yml"

NATIVE_RUNTIME_ADDONS = {
    "bcrypt",
    "better-sqlite3",
    "canvas",
    "sharp",
    "sqlite3",
}


def _parse_from_stages(dockerfile_text: str) -> dict[str, str]:
    stages: dict[str, str] = {}
    for line in dockerfile_text.splitlines():
        stripped = line.strip()
        m = re.match(r"^FROM\s+(.+?)\s+AS\s+([A-Za-z0-9_-]+)\s*$", stripped, re.IGNORECASE)
        if m:
            stages[m.group(2).lower()] = m.group(1).strip()
    return stages


def _resolve_root_from(stage_name: str, stages: dict[str, str]) -> str:
    seen: set[str] = set()
    current = stage_name.lower()
    while current in stages and current not in seen:
        seen.add(current)
        target = stages[current]
        first_token = target.split()[0].lower()
        if first_token in stages:
            current = first_token
        else:
            return target
    return stages.get(current, "")


@pytest.mark.eval
def test_frontend_builder_uses_buildplatform_to_avoid_qemu_sigill() -> None:
    """Next.js SWC build stages must run on $BUILDPLATFORM, while runner stays target-arch."""
    text = FRONTEND_DOCKERFILE.read_text(encoding="utf-8")
    stages = _parse_from_stages(text)

    assert "deps" in stages, "frontend/Dockerfile must define a deps stage"
    assert "builder" in stages, "frontend/Dockerfile must define a builder stage"
    assert "runner" in stages, "frontend/Dockerfile must define a runner stage"

    deps_root = _resolve_root_from("deps", stages)
    builder_root = _resolve_root_from("builder", stages)
    runner_root = _resolve_root_from("runner", stages)

    assert "--platform=$BUILDPLATFORM" in deps_root, (
        "deps stage must inherit from --platform=$BUILDPLATFORM to avoid QEMU ARM64 crashes"
    )
    assert "--platform=$BUILDPLATFORM" in builder_root, (
        "builder stage must inherit from --platform=$BUILDPLATFORM so Next.js SWC runs natively"
    )
    assert "--platform=$BUILDPLATFORM" not in runner_root, (
        "runner stage must stay on target platform so linux/amd64 and linux/arm64 ship native Node"
    )


@pytest.mark.eval
def test_frontend_runtime_dependencies_have_no_native_addons() -> None:
    """Standalone build-on-host copy is safe only when runtime deps stay pure JS."""
    pkg = json.loads(FRONTEND_PACKAGE_JSON.read_text(encoding="utf-8"))
    deps = set((pkg.get("dependencies") or {}).keys())
    found_native = deps & NATIVE_RUNTIME_ADDONS
    assert not found_native, (
        f"Native runtime addons found in frontend/package.json: {sorted(found_native)}. "
        "Re-evaluate cross-platform standalone Docker copy before adding native runtime modules."
    )


@pytest.mark.eval
def test_release_workflow_uses_native_arm64_runners_without_qemu() -> None:
    """GHCR multi-arch builds must run natively on amd64 + arm64 to avoid QEMU SIGILL crashes."""
    workflow = RELEASE_WORKFLOW.read_text(encoding="utf-8")

    assert "setup-qemu-action" not in workflow, (
        "release.yml must not use QEMU emulation for linux/arm64 (Playwright Chromium driver "
        "crashes with SIGILL under QEMU); use native ubuntu-24.04-arm runners instead."
    )
    assert "ubuntu-24.04-arm" in workflow, (
        "release.yml must build linux/arm64 images natively on ubuntu-24.04-arm."
    )
    assert "imagetools create" in workflow, (
        "release.yml must merge per-architecture digests into a unified multi-arch manifest "
        "via docker buildx imagetools create."
    )
    assert "org.opencontainers.image.licenses=MIT" in workflow, (
        "release.yml must preserve the MIT OCI license label on published GHCR images."
    )
