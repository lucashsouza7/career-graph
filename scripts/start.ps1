param(
    [ValidateSet("up", "down", "logs", "status", "ps")]
    [string]$Action = "up",
    [switch]$Build
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

. (Join-Path $PSScriptRoot "_port_helper.ps1")

$ComposeArgs = @("compose")
$BindHost = if ($env:BIND_HOST) { $env:BIND_HOST } else { "127.0.0.1" }

function Assert-Docker {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        Write-Error "'docker' is required."
        exit 1
    }
}

switch ($Action) {
    "up" {
        Assert-Docker
        $preferredFrontend = if ($env:FRONTEND_PORT) { [int]$env:FRONTEND_PORT } else { 3000 }
        $preferredBackend = if ($env:BACKEND_PORT) { [int]$env:BACKEND_PORT } else { 8000 }

        $resolvedFrontend = Resolve-CareerGraphPort -Service "frontend" -InternalPort 3000 -PreferredPort $preferredFrontend -BindHost $BindHost -MaxOffset 20 -ComposeArgs $ComposeArgs
        $resolvedBackend = Resolve-CareerGraphPort -Service "backend" -InternalPort 8000 -PreferredPort $preferredBackend -BindHost $BindHost -MaxOffset 20 -ExcludePort $resolvedFrontend -ComposeArgs $ComposeArgs

        $env:BIND_HOST = $BindHost
        $env:FRONTEND_PORT = "$resolvedFrontend"
        $env:BACKEND_PORT = "$resolvedBackend"

        Write-Host "Starting CareerGraph (Web UI port $resolvedFrontend, API port $resolvedBackend, bound to $BindHost)..."
        $upArgs = @("up", "-d")
        if ($Build) { $upArgs += "--build" }
        & docker @ComposeArgs @upArgs
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

        Write-Host ""
        Write-Host "CareerGraph is ready:"
        Write-Host "  Web UI: http://localhost:$resolvedFrontend"
        Write-Host "  API:    http://localhost:$resolvedBackend/api/v1/health/ready"
    }
    "down" {
        Assert-Docker
        & docker @ComposeArgs down
    }
    "logs" {
        Assert-Docker
        & docker @ComposeArgs logs -f backend frontend
    }
    default {
        Assert-Docker
        & docker @ComposeArgs ps
    }
}
