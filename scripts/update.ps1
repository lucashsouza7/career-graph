$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

foreach ($cmd in @("git", "docker")) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Error "'$cmd' is required to update CareerGraph."
        exit 1
    }
}

Write-Host "Updating CareerGraph in $RepoRoot..."
Write-Host "Your local Docker named volumes (PostgreSQL, RAG embeddings, and encrypted Vault) will stay intact."
Write-Host ""

Write-Host "[1/2] Pulling latest commits (git pull --ff-only)..."
git pull --ff-only
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Write-Host ""
Write-Host "[2/2] Downloading pre-built multi-arch images (docker compose pull)..."
docker compose pull
if ($LASTEXITCODE -eq 0) {
    Write-Host "Starting updated containers (docker compose up -d)..."
    docker compose up -d
} else {
    Write-Host "Pre-built images unavailable; falling back to local build (docker compose up --build -d)..."
    docker compose up --build -d
}
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Write-Host ""
Write-Host "CareerGraph is updated and running at http://localhost:3000"
