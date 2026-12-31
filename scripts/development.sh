#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

ACTION="${1:-up}"
COMPOSE_CMD=(docker compose -f docker-compose.yml -f docker-compose.development.yml)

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
manifest["description"] = "Developer-only capture targeting local CareerGraph Development at localhost:3001."
manifest["host_permissions"] = ["http://localhost:3001/*", "http://127.0.0.1:3001/*"]
for cs in manifest.get("content_scripts", []):
    cs["matches"] = ["http://localhost:3001/*", "http://127.0.0.1:3001/*"]
if "action" in manifest:
    manifest["action"]["default_title"] = "Save job to CareerGraph [DEVELOPMENT]"
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

for name in ("popup.js", "background.js", "localhost_bridge.js", "popup.html"):
    p = dst / name
    if p.is_file():
        txt = p.read_text(encoding="utf-8")
        txt = txt.replace("http://localhost:3000", "http://localhost:3001")
        txt = txt.replace("http://127.0.0.1:3000", "http://127.0.0.1:3001")
        if name == "popup.js":
            txt = txt.replace('localBadge: "Local Only"', 'localBadge: "DEVELOPMENT :3001"')
            txt = txt.replace('localBadge: "Somente Local"', 'localBadge: "DEVELOPMENT :3001"')
            txt = txt.replace("Start it with docker compose up", "Start it with ./scripts/development.sh up")
            txt = txt.replace("Inicie com docker compose up", "Inicie com ./scripts/development.sh up")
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
    echo "Starting isolated CareerGraph DEVELOPMENT stack (ports 3001 / 8001)..."
    echo "Production data and volumes on ports 3000 / 8000 are completely untouched."
    "${COMPOSE_CMD[@]}" up --build -d
    echo ""
    echo "Development Web UI: http://localhost:3001"
    echo "Development API:    http://localhost:8001/api/v1/health"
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
