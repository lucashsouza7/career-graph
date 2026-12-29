#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

ACTION="${1:-up}"
COMPOSE_CMD=(docker compose -f docker-compose.yml -f docker-compose.staging.yml)

generate_staging_extension() {
  python3 - <<'EOF'
import json
import pathlib
import shutil

src = pathlib.Path("extension")
dst = pathlib.Path("extension-staging")
if dst.exists():
    shutil.rmtree(dst)
shutil.copytree(src, dst)

manifest_path = dst / "manifest.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
manifest["name"] = "CareerGraph [STAGING]: 1-Click Job Capture"
manifest["description"] = "Developer-only staging capture targeting local CareerGraph Staging at localhost:3001."
manifest["host_permissions"] = ["http://localhost:3001/*", "http://127.0.0.1:3001/*"]
for cs in manifest.get("content_scripts", []):
    cs["matches"] = ["http://localhost:3001/*", "http://127.0.0.1:3001/*"]
if "action" in manifest:
    manifest["action"]["default_title"] = "Save job to CareerGraph [STAGING]"
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

for name in ("popup.js", "background.js", "localhost_bridge.js", "popup.html"):
    p = dst / name
    if p.is_file():
        txt = p.read_text(encoding="utf-8")
        txt = txt.replace("http://localhost:3000", "http://localhost:3001")
        txt = txt.replace("http://127.0.0.1:3000", "http://127.0.0.1:3001")
        if name == "popup.js":
            txt = txt.replace('localBadge: "Local Only"', 'localBadge: "STAGING :3001"')
            txt = txt.replace('localBadge: "Somente Local"', 'localBadge: "STAGING :3001"')
        p.write_text(txt, encoding="utf-8")

css_path = dst / "popup.css"
if css_path.is_file():
    css_path.write_text(
        css_path.read_text(encoding="utf-8")
        + "\n.badge { background: rgba(245, 158, 11, 0.18) !important; color: #f59e0b !important; border-color: rgba(245, 158, 11, 0.45) !important; }\n",
        encoding="utf-8",
    )

print("Generated untracked staging extension at ./extension-staging/")
EOF
}

case "${ACTION}" in
  up)
    command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
    echo "Starting isolated CareerGraph STAGING stack (ports 3001 / 8001)..."
    echo "Production data and volumes on ports 3000 / 8000 are completely untouched."
    "${COMPOSE_CMD[@]}" up --build -d
    echo ""
    echo "Staging Web UI: http://localhost:3001"
    echo "Staging API:    http://localhost:8001/api/v1/health"
    ;;
  extension)
    generate_staging_extension
    echo "Load ./extension-staging/ via chrome://extensions -> Load unpacked (ignored by git)."
    ;;
  down)
    command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
    echo "Stopping CareerGraph STAGING stack (preserving staging volumes)..."
    "${COMPOSE_CMD[@]}" down
    ;;
  reset)
    command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
    echo "Stopping CareerGraph STAGING stack and removing staging volumes..."
    "${COMPOSE_CMD[@]}" down -v
    ;;
  logs)
    command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
    "${COMPOSE_CMD[@]}" logs -f backend frontend
    ;;
  ps|status)
    command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
    "${COMPOSE_CMD[@]}" ps
    ;;
  *)
    echo "Usage: ./scripts/staging.sh [up|extension|down|reset|logs|status]" >&2
    exit 1
    ;;
esac
