param(
    [ValidateSet("up", "extension", "down", "reset", "logs", "status", "ps")]
    [string]$Action = "up"
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$ComposeArgs = @("compose", "-f", "docker-compose.yml", "-f", "docker-compose.staging.yml")

function New-StagingExtension {
    $src = Join-Path $RepoRoot "extension"
    $dst = Join-Path $RepoRoot "extension-staging"
    if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
    Copy-Item -Recurse -Force $src $dst

    $manifestPath = Join-Path $dst "manifest.json"
    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    $manifest.name = "CareerGraph [STAGING]: 1-Click Job Capture"
    $manifest.description = "Developer-only staging capture targeting local CareerGraph Staging at localhost:3001."
    $manifest.host_permissions = @("http://localhost:3001/*", "http://127.0.0.1:3001/*")
    foreach ($cs in $manifest.content_scripts) {
        $cs.matches = @("http://localhost:3001/*", "http://127.0.0.1:3001/*")
    }
    if ($manifest.action) {
        $manifest.action.default_title = "Save job to CareerGraph [STAGING]"
    }
    $manifest | ConvertTo-Json -Depth 10 | Set-Content -Path $manifestPath -Encoding UTF8

    foreach ($name in @("popup.js", "background.js", "localhost_bridge.js", "popup.html")) {
        $p = Join-Path $dst $name
        if (Test-Path $p) {
            $txt = Get-Content $p -Raw
            $txt = $txt.Replace("http://localhost:3000", "http://localhost:3001").Replace("http://127.0.0.1:3000", "http://127.0.0.1:3001")
            if ($name -eq "popup.js") {
                $txt = $txt.Replace('localBadge: "Local Only"', 'localBadge: "STAGING :3001"').Replace('localBadge: "Somente Local"', 'localBadge: "STAGING :3001"')
            }
            Set-Content -Path $p -Value $txt -Encoding UTF8
        }
    }

    $cssPath = Join-Path $dst "popup.css"
    if (Test-Path $cssPath) {
        Add-Content -Path $cssPath -Value "`n.badge { background: rgba(245, 158, 11, 0.18) !important; color: #f59e0b !important; border-color: rgba(245, 158, 11, 0.45) !important; }"
    }
    Write-Host "Generated untracked staging extension at .\extension-staging\"
    Write-Host "Load .\extension-staging\ via chrome://extensions -> Load unpacked (ignored by git)."
}

switch ($Action) {
    "extension" {
        New-StagingExtension
    }
    "up" {
        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Error "'docker' is required."; exit 1 }
        Write-Host "Starting isolated CareerGraph STAGING stack (ports 3001 / 8001)..."
        Write-Host "Production data and volumes on ports 3000 / 8000 are completely untouched."
        & docker @ComposeArgs up --build -d
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Write-Host ""
        Write-Host "Staging Web UI: http://localhost:3001"
        Write-Host "Staging API:    http://localhost:8001/api/v1/health"
    }
    "down" {
        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Error "'docker' is required."; exit 1 }
        & docker @ComposeArgs down
    }
    "reset" {
        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Error "'docker' is required."; exit 1 }
        & docker @ComposeArgs down -v
    }
    "logs" {
        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Error "'docker' is required."; exit 1 }
        & docker @ComposeArgs logs -f backend frontend
    }
    default {
        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Error "'docker' is required."; exit 1 }
        & docker @ComposeArgs ps
    }
}
