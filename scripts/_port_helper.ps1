# Shared local port availability checker for CareerGraph startup scripts (Windows PowerShell).
# Checks whether a preferred host port is free or already owned by the same Compose project;
# otherwise scans up to +20 ports and returns the first free port.

function Get-CareerGraphOwnPublishedPort {
    param(
        [Parameter(Mandatory = $true)][string]$Service,
        [Parameter(Mandatory = $true)][int]$InternalPort,
        [Parameter(Mandatory = $true)][string[]]$ComposeArgs
    )

    try {
        $mapped = (& docker @ComposeArgs port $Service $InternalPort 2>$null | Select-Object -First 1)
        if ($mapped -and $mapped -match ":(\d+)$") {
            return [int]$Matches[1]
        }
    } catch {
        return $null
    }
    return $null
}

function Test-CareerGraphPortInUse {
    param(
        [Parameter(Mandatory = $true)][int]$Port,
        [string]$BindHost = "127.0.0.1"
    )

    foreach ($probeHost in @("127.0.0.1", "::1")) {
        try {
            $family = if ($probeHost -eq "::1") {
                [System.Net.Sockets.AddressFamily]::InterNetworkV6
            } else {
                [System.Net.Sockets.AddressFamily]::InterNetwork
            }
            $client = New-Object System.Net.Sockets.TcpClient($family)
            $async = $client.BeginConnect($probeHost, $Port, $null, $null)
            $connected = $async.AsyncWaitHandle.WaitOne(150, $false)
            if ($connected -and $client.Connected) {
                $client.EndConnect($async)
                $client.Close()
                return $true
            }
            $client.Close()
        } catch {
            # Continue to bind probe.
        }
    }

    $hostsToCheck = @("127.0.0.1")
    if ($BindHost -and $BindHost -notin $hostsToCheck) {
        $hostsToCheck += $BindHost
    }

    foreach ($hostIp in $hostsToCheck) {
        try {
            $ipAddress = [System.Net.IPAddress]::Parse($hostIp)
            $listener = New-Object System.Net.Sockets.TcpListener($ipAddress, $Port)
            $listener.Start()
            $listener.Stop()
        } catch {
            return $true
        }
    }

    return $false
}

function Resolve-CareerGraphPort {
    param(
        [Parameter(Mandatory = $true)][string]$Service,
        [Parameter(Mandatory = $true)][int]$InternalPort,
        [Parameter(Mandatory = $true)][int]$PreferredPort,
        [string]$BindHost = "127.0.0.1",
        [int]$MaxOffset = 20,
        [int]$ExcludePort = 0,
        [Parameter(Mandatory = $true)][string[]]$ComposeArgs
    )

    $ownPort = Get-CareerGraphOwnPublishedPort -Service $Service -InternalPort $InternalPort -ComposeArgs $ComposeArgs

    for ($offset = 0; $offset -le $MaxOffset; $offset++) {
        $candidate = $PreferredPort + $offset
        if ($ExcludePort -gt 0 -and $candidate -eq $ExcludePort) {
            continue
        }

        if ($null -ne $ownPort -and $candidate -eq $ownPort) {
            if ($candidate -ne $PreferredPort) {
                Write-Host "Note: Reusing active CareerGraph $Service port $candidate." -ForegroundColor Yellow
            }
            return $candidate
        }

        if (-not (Test-CareerGraphPortInUse -Port $candidate -BindHost $BindHost)) {
            if ($candidate -ne $PreferredPort) {
                Write-Host "Port $PreferredPort ($Service) is already in use by another application. Automatically switching to port $candidate." -ForegroundColor Yellow
            }
            return $candidate
        }
    }

    throw "Could not find a free port for $Service between $PreferredPort and $($PreferredPort + $MaxOffset)."
}
