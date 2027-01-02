#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

# shellcheck source=scripts/_port_helper.sh
source "${SCRIPT_DIR}/_port_helper.sh"

ACTION="${1:-up}"
COMPOSE_CMD=(docker compose -f docker-compose.yml -f docker-compose.development.yml)
BIND_HOST="${BIND_HOST:-127.0.0.1}"

generate_development_extension() {
  python3 - <<'EOF'
import json
import pathlib
import shutil

src = pathlib.Path("extension")
dst = pathlib.Path("extension-development")
preserved_docs = {
    name: (dst / name).read_text(encoding="utf-8")
    for name in ("README.md", "CHANGELOG.md")
    if (dst / name).is_file()
}
if dst.exists():
    shutil.rmtree(dst)
shutil.copytree(src, dst, ignore=shutil.ignore_patterns("README*.md", "CHANGELOG*.md"))
for name, content in preserved_docs.items():
    (dst / name).write_text(content, encoding="utf-8")

manifest_path = dst / "manifest.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
manifest["name"] = "CareerGraph [DEVELOPMENT]: 1-Click Job Capture"
manifest["description"] = (
    "Developer-only capture targeting local CareerGraph Development "
    "(auto-detects active localhost port starting at 3001)."
)
manifest["host_permissions"] = ["http://localhost/*", "http://127.0.0.1/*"]
for cs in manifest.get("content_scripts", []):
    cs["matches"] = ["http://localhost/*", "http://127.0.0.1/*"]
if "action" in manifest:
    manifest["action"]["default_title"] = "Save job to CareerGraph [DEVELOPMENT]"
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

for name in ("popup.js", "popup.html"):
    p = dst / name
    if p.is_file():
        txt = p.read_text(encoding="utf-8")
        if name == "popup.js":
            txt = txt.replace('const TARGET_ENV = "production";', 'const TARGET_ENV = "development";')
            txt = txt.replace("const DEFAULT_PORT = 3000;", "const DEFAULT_PORT = 3001;")
            txt = txt.replace(
                'const START_COMMAND_HINT = "./scripts/start.sh";',
                'const START_COMMAND_HINT = "./scripts/development.sh up";',
            )
            txt = txt.replace(
                'const STORAGE_PORT_KEY = "careergraph_ext_active_port_prod";',
                'const STORAGE_PORT_KEY = "careergraph_ext_active_port_dev";',
            )
            txt = txt.replace('localBadge: "Local Only"', 'localBadge: "DEVELOPMENT :3001"')
            txt = txt.replace('localBadge: "Somente Local"', 'localBadge: "DEVELOPMENT :3001"')
        elif name == "popup.html":
            txt = txt.replace("http://localhost:3000", "http://localhost:3001")
        p.write_text(txt, encoding="utf-8")

css_path = dst / "popup.css"
if css_path.is_file():
    css_path.write_text(
        css_path.read_text(encoding="utf-8")
        + "\n.badge { background: rgba(245, 158, 11, 0.18) !important; color: #f59e0b !important; border-color: rgba(245, 158, 11, 0.45) !important; }\n",
        encoding="utf-8",
    )

print("Synced development extension at ./extension-development/")
EOF
}

case "${ACTION}" in
  up)
    command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
    PREFERRED_DEV_FRONTEND_PORT="${FRONTEND_DEV_PORT:-3001}"
    PREFERRED_DEV_BACKEND_PORT="${BACKEND_DEV_PORT:-8001}"

    RESOLVED_DEV_FRONTEND_PORT="$(cg_resolve_port "frontend" 3000 "${PREFERRED_DEV_FRONTEND_PORT}" "${BIND_HOST}" 20 "" "${COMPOSE_CMD[@]}")"
    RESOLVED_DEV_BACKEND_PORT="$(cg_resolve_port "backend" 8000 "${PREFERRED_DEV_BACKEND_PORT}" "${BIND_HOST}" 20 "${RESOLVED_DEV_FRONTEND_PORT}" "${COMPOSE_CMD[@]}")"

    export BIND_HOST
    export FRONTEND_DEV_PORT="${RESOLVED_DEV_FRONTEND_PORT}"
    export BACKEND_DEV_PORT="${RESOLVED_DEV_BACKEND_PORT}"

    echo "Starting isolated CareerGraph DEVELOPMENT stack (ports ${FRONTEND_DEV_PORT} / ${BACKEND_DEV_PORT})..."
    echo "Production data and volumes are completely untouched."
    "${COMPOSE_CMD[@]}" up --build -d
    echo ""
    echo "Development Web UI: http://localhost:${FRONTEND_DEV_PORT}"
    echo "Development API:    http://localhost:${BACKEND_DEV_PORT}/api/v1/health"
    ;;
  extension)
    generate_development_extension
    echo "Load ./extension-development/ via chrome://extensions -> Load unpacked."
    ;;
  down)
    command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
    echo "Stopping CareerGraph DEVELOPMENT stack (preserving development volumes)..."
    "${COMPOSE_CMD[@]}" down
    ;;
  reset)
    command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
    echo "Stopping CareerGraph DEVELOPMENT stack and removing development volumes..."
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
    echo "Usage: ./scripts/development.sh [up|extension|down|reset|logs|status]" >&2
    exit 1
    ;;
esac
