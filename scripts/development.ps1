param(
    [ValidateSet("up", "extension", "down", "reset", "logs", "status", "ps")]
    [string]$Action = "up"
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$ComposeArgs = @("compose", "-f", "docker-compose.yml", "-f", "docker-compose.development.yml")

function New-DevelopmentExtension {
    $src = Join-Path $RepoRoot "extension"
    $dst = Join-Path $RepoRoot "extension-development"
    $preservedDocs = @{}
    foreach ($docName in @("README.md", "CHANGELOG.md")) {
        $docPath = Join-Path $dst $docName
        if (Test-Path $docPath) { $preservedDocs[$docName] = Get-Content $docPath -Raw }
    }
    if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
    Copy-Item -Recurse -Force $src $dst
    Get-ChildItem -Path $dst -Include "README*.md","CHANGELOG*.md" -File -ErrorAction SilentlyContinue | Remove-Item -Force
    foreach ($entry in $preservedDocs.GetEnumerator()) {
        Set-Content -Path (Join-Path $dst $entry.Key) -Value $entry.Value -Encoding UTF8
    }

    $manifestPath = Join-Path $dst "manifest.json"
    $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
    $manifest.name = "CareerGraph [DEVELOPMENT]: 1-Click Job Capture"
    $manifest.description = "Developer-only capture targeting local CareerGraph Development at localhost:3001."
    $manifest.host_permissions = @("http://localhost:3001/*", "http://127.0.0.1:3001/*")
    foreach ($cs in $manifest.content_scripts) {
        $cs.matches = @("http://localhost:3001/*", "http://127.0.0.1:3001/*")
    }
    if ($manifest.action) {
        $manifest.action.default_title = "Save job to CareerGraph [DEVELOPMENT]"
    }
    $manifest | ConvertTo-Json -Depth 10 | Set-Content -Path $manifestPath -Encoding UTF8

    foreach ($name in @("popup.js", "background.js", "localhost_bridge.js", "popup.html")) {
        $p = Join-Path $dst $name
        if (Test-Path $p) {
            $txt = Get-Content $p -Raw
            $txt = $txt.Replace("http://localhost:3000", "http://localhost:3001").Replace("http://127.0.0.1:3000", "http://127.0.0.1:3001")
            if ($name -eq "popup.js") {
                $txt = $txt.Replace('localBadge: "Local Only"', 'localBadge: "DEVELOPMENT :3001"').Replace('localBadge: "Somente Local"', 'localBadge: "DEVELOPMENT :3001"')
                $txt = $txt.Replace("Start it with docker compose up", "Start it with .\scripts\development.ps1 up").Replace("Inicie com docker compose up", "Inicie com .\scripts\development.ps1 up")
            }
            Set-Content -Path $p -Value $txt -Encoding UTF8
        }
    }

    $cssPath = Join-Path $dst "popup.css"
    if (Test-Path $cssPath) {
        Add-Content -Path $cssPath -Value "`n.badge { background: rgba(245, 158, 11, 0.18) !important; color: #f59e0b !important; border-color: rgba(245, 158, 11, 0.45) !important; }"
    }
    Write-Host "Synced development extension at .\extension-development\"
    Write-Host "Load .\extension-development\ via chrome://extensions -> Load unpacked."
}

switch ($Action) {
    "extension" {
        New-DevelopmentExtension
    }
    "up" {
        if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Error "'docker' is required."; exit 1 }
        Write-Host "Starting isolated CareerGraph DEVELOPMENT stack (ports 3001 / 8001)..."
        Write-Host "Production data and volumes on ports 3000 / 8000 are completely untouched."
        & docker @ComposeArgs up --build -d
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Write-Host ""
        Write-Host "Development Web UI: http://localhost:3001"
        Write-Host "Development API:    http://localhost:8001/api/v1/health"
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
