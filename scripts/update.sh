#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

for cmd in git docker; do
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "Error: '${cmd}' is required to update CareerGraph." >&2
    exit 1
  fi
done

echo "Updating CareerGraph in ${REPO_ROOT}..."
echo "Your local Docker named volumes (PostgreSQL, RAG embeddings, and encrypted Vault) will stay intact."
echo ""

echo "[1/2] Pulling latest commits (git pull --ff-only)..."
git pull --ff-only

echo ""
echo "[2/2] Downloading pre-built multi-arch images (docker compose pull)..."
if docker compose pull; then
  echo "Starting updated containers (docker compose up -d)..."
  docker compose up -d
else
  echo "Pre-built images unavailable; falling back to local build (docker compose up --build -d)..."
  docker compose up --build -d
fi

echo ""
echo "CareerGraph is updated and running at http://localhost:3000"
