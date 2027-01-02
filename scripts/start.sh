#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

# shellcheck source=scripts/_port_helper.sh
source "${SCRIPT_DIR}/_port_helper.sh"

ACTION="${1:-up}"
shift || true

COMPOSE_CMD=(docker compose)
BIND_HOST="${BIND_HOST:-127.0.0.1}"

require_docker() {
  command -v docker >/dev/null 2>&1 || { echo "Error: 'docker' is required." >&2; exit 1; }
}

case "${ACTION}" in
  up)
    require_docker
    PREFERRED_FRONTEND_PORT="${FRONTEND_PORT:-3000}"
    PREFERRED_BACKEND_PORT="${BACKEND_PORT:-8000}"

    RESOLVED_FRONTEND_PORT="$(cg_resolve_port "frontend" 3000 "${PREFERRED_FRONTEND_PORT}" "${BIND_HOST}" 20 "" "${COMPOSE_CMD[@]}")"
    RESOLVED_BACKEND_PORT="$(cg_resolve_port "backend" 8000 "${PREFERRED_BACKEND_PORT}" "${BIND_HOST}" 20 "${RESOLVED_FRONTEND_PORT}" "${COMPOSE_CMD[@]}")"

    export BIND_HOST
    export FRONTEND_PORT="${RESOLVED_FRONTEND_PORT}"
    export BACKEND_PORT="${RESOLVED_BACKEND_PORT}"

    echo "Starting CareerGraph (Web UI port ${FRONTEND_PORT}, API port ${BACKEND_PORT}, bound to ${BIND_HOST})..."
    "${COMPOSE_CMD[@]}" up -d "$@"

    echo ""
    echo "CareerGraph is ready:"
    echo "  Web UI: http://localhost:${FRONTEND_PORT}"
    echo "  API:    http://localhost:${BACKEND_PORT}/api/v1/health/ready"
    ;;
  down)
    require_docker
    "${COMPOSE_CMD[@]}" down "$@"
    ;;
  logs)
    require_docker
    "${COMPOSE_CMD[@]}" logs -f backend frontend "$@"
    ;;
  ps|status)
    require_docker
    "${COMPOSE_CMD[@]}" ps "$@"
    ;;
  *)
    echo "Usage: ./scripts/start.sh [up|down|logs|status] [docker compose flags]" >&2
    exit 1
    ;;
esac
