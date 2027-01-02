$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

. (Join-Path $PSScriptRoot "_port_helper.ps1")

foreach ($cmd in @("git", "docker")) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Error "'$cmd' is required to update CareerGraph."
        exit 1
    }
}

$ComposeArgs = @("compose")
$BindHost = if ($env:BIND_HOST) { $env:BIND_HOST } else { "127.0.0.1" }

Write-Host "Updating CareerGraph in $RepoRoot..."
Write-Host "Your local Docker named volumes (PostgreSQL, RAG embeddings, and encrypted Vault) will stay intact."
Write-Host ""

Write-Host "[1/2] Pulling latest commits (git pull --ff-only)..."
git pull --ff-only
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

$preferredFrontend = if ($env:FRONTEND_PORT) { [int]$env:FRONTEND_PORT } else { 3000 }
$preferredBackend = if ($env:BACKEND_PORT) { [int]$env:BACKEND_PORT } else { 8000 }
$resolvedFrontend = Resolve-CareerGraphPort -Service "frontend" -InternalPort 3000 -PreferredPort $preferredFrontend -BindHost $BindHost -MaxOffset 20 -ComposeArgs $ComposeArgs
$resolvedBackend = Resolve-CareerGraphPort -Service "backend" -InternalPort 8000 -PreferredPort $preferredBackend -BindHost $BindHost -MaxOffset 20 -ExcludePort $resolvedFrontend -ComposeArgs $ComposeArgs

$env:BIND_HOST = $BindHost
$env:FRONTEND_PORT = "$resolvedFrontend"
$env:BACKEND_PORT = "$resolvedBackend"

Write-Host ""
Write-Host "[2/2] Downloading pre-built multi-arch images (docker compose pull)..."
& docker @ComposeArgs pull
if ($LASTEXITCODE -eq 0) {
    Write-Host "Starting updated containers (docker compose up -d)..."
    & docker @ComposeArgs up -d
} else {
    Write-Host "Pre-built images unavailable; falling back to local build (docker compose up --build -d)..."
    & docker @ComposeArgs up --build -d
}
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Write-Host ""
Write-Host "CareerGraph is updated and running at http://localhost:$resolvedFrontend"
Write-Host "API Readiness: http://localhost:$resolvedBackend/api/v1/health/ready"
