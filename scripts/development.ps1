param(
    [ValidateSet("up", "extension", "down", "reset", "logs", "status", "ps")]
    [string]$Action = "up"
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

. (Join-Path $PSScriptRoot "_port_helper.ps1")

$ComposeArgs = @("compose", "-f", "docker-compose.yml", "-f", "docker-compose.development.yml")
$BindHost = if ($env:BIND_HOST) { $env:BIND_HOST } else { "127.0.0.1" }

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
    $manifest.description = "Developer-only capture targeting local CareerGraph Development (auto-detects active localhost port starting at 3001)."
    $manifest.host_permissions = @("http://localhost/*", "http://127.0.0.1/*")
    foreach ($cs in $manifest.content_scripts) {
        $cs.matches = @("http://localhost/*", "http://127.0.0.1/*")
    }
    if ($manifest.action) {
        $manifest.action.default_title = "Save job to CareerGraph [DEVELOPMENT]"
    }
    $manifest | ConvertTo-Json -Depth 10 | Set-Content -Path $manifestPath -Encoding UTF8

    foreach ($name in @("popup.js", "popup.html")) {
        $p = Join-Path $dst $name
        if (Test-Path $p) {
            $txt = Get-Content $p -Raw
            if ($name -eq "popup.js") {
                $txt = $txt.Replace('const TARGET_ENV = "production";', 'const TARGET_ENV = "development";')
                $txt = $txt.Replace("const DEFAULT_PORT = 3000;", "const DEFAULT_PORT = 3001;")
                $txt = $txt.Replace('const START_COMMAND_HINT = "./scripts/start.sh";', 'const START_COMMAND_HINT = ".\scripts\development.ps1 up";')
                $txt = $txt.Replace('const STORAGE_PORT_KEY = "careergraph_ext_active_port_prod";', 'const STORAGE_PORT_KEY = "careergraph_ext_active_port_dev";')
                $txt = $txt.Replace('localBadge: "Local Only"', 'localBadge: "DEVELOPMENT :3001"')
                $txt = $txt.Replace('localBadge: "Somente Local"', 'localBadge: "DEVELOPMENT :3001"')
            } elseif ($name -eq "popup.html") {
                $txt = $txt.Replace("http://localhost:3000", "http://localhost:3001")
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
        $preferredDevFrontend = if ($env:FRONTEND_DEV_PORT) { [int]$env:FRONTEND_DEV_PORT } else { 3001 }
        $preferredDevBackend = if ($env:BACKEND_DEV_PORT) { [int]$env:BACKEND_DEV_PORT } else { 8001 }

        $resolvedDevFrontend = Resolve-CareerGraphPort -Service "frontend" -InternalPort 3000 -PreferredPort $preferredDevFrontend -BindHost $BindHost -MaxOffset 20 -ComposeArgs $ComposeArgs
        $resolvedDevBackend = Resolve-CareerGraphPort -Service "backend" -InternalPort 8000 -PreferredPort $preferredDevBackend -BindHost $BindHost -MaxOffset 20 -ExcludePort $resolvedDevFrontend -ComposeArgs $ComposeArgs

        $env:BIND_HOST = $BindHost
        $env:FRONTEND_DEV_PORT = "$resolvedDevFrontend"
        $env:BACKEND_DEV_PORT = "$resolvedDevBackend"

        Write-Host "Starting isolated CareerGraph DEVELOPMENT stack (ports $resolvedDevFrontend / $resolvedDevBackend)..."
        Write-Host "Production data and volumes are completely untouched."
        & docker @ComposeArgs up --build -d
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        Write-Host ""
        Write-Host "Development Web UI: http://localhost:$resolvedDevFrontend"
        Write-Host "Development API:    http://localhost:$resolvedDevBackend/api/v1/health"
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
