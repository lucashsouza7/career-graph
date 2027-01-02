#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

# shellcheck source=scripts/_port_helper.sh
source "${SCRIPT_DIR}/_port_helper.sh"

for cmd in git docker; do
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "Error: '${cmd}' is required to update CareerGraph." >&2
    exit 1
  fi
done

COMPOSE_CMD=(docker compose)
BIND_HOST="${BIND_HOST:-127.0.0.1}"

echo "Updating CareerGraph in ${REPO_ROOT}..."
echo "Your local Docker named volumes (PostgreSQL, RAG embeddings, and encrypted Vault) will stay intact."
echo ""

echo "[1/2] Pulling latest commits (git pull --ff-only)..."
git pull --ff-only

PREFERRED_FRONTEND_PORT="${FRONTEND_PORT:-3000}"
PREFERRED_BACKEND_PORT="${BACKEND_PORT:-8000}"
RESOLVED_FRONTEND_PORT="$(cg_resolve_port "frontend" 3000 "${PREFERRED_FRONTEND_PORT}" "${BIND_HOST}" 20 "" "${COMPOSE_CMD[@]}")"
RESOLVED_BACKEND_PORT="$(cg_resolve_port "backend" 8000 "${PREFERRED_BACKEND_PORT}" "${BIND_HOST}" 20 "${RESOLVED_FRONTEND_PORT}" "${COMPOSE_CMD[@]}")"

export BIND_HOST
export FRONTEND_PORT="${RESOLVED_FRONTEND_PORT}"
export BACKEND_PORT="${RESOLVED_BACKEND_PORT}"

echo ""
echo "[2/2] Downloading pre-built multi-arch images (docker compose pull)..."
if "${COMPOSE_CMD[@]}" pull; then
  echo "Starting updated containers (docker compose up -d)..."
  "${COMPOSE_CMD[@]}" up -d
else
  echo "Pre-built images unavailable; falling back to local build (docker compose up --build -d)..."
  "${COMPOSE_CMD[@]}" up --build -d
fi

echo ""
echo "CareerGraph is updated and running at http://localhost:${FRONTEND_PORT}"
echo "API Readiness: http://localhost:${BACKEND_PORT}/api/v1/health/ready"
