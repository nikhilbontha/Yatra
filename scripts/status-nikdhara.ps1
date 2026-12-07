$ErrorActionPreference = "Continue"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$LogsDir = Join-Path $ProjectRoot "logs"
$SupPidFile = Join-Path $LogsDir "nikdhara-supervisor.pid"
$SrvPidFile = Join-Path $LogsDir "nikdhara-server.pid"
$OutLog = Join-Path $LogsDir "nikdhara-out.log"
$ErrLog = Join-Path $LogsDir "nikdhara-err.log"

Write-Host "=== NIKDHARA Server Status ===" -ForegroundColor Cyan

$supPid = if (Test-Path $SupPidFile) { Get-Content $SupPidFile -ErrorAction SilentlyContinue | Select-Object -First 1 } else { $null }
$srvPid = if (Test-Path $SrvPidFile) { Get-Content $SrvPidFile -ErrorAction SilentlyContinue | Select-Object -First 1 } else { $null }

$supAlive = if ($supPid -and (Get-Process -Id $supPid -ErrorAction SilentlyContinue)) { "RUNNING (PID $supPid)" } else { "STOPPED" }
$srvAlive = if ($srvPid -and (Get-Process -Id $srvPid -ErrorAction SilentlyContinue)) { "RUNNING (PID $srvPid)" } else { "STOPPED" }

Write-Host "Supervisor     : $supAlive"
Write-Host "Next.js Server : $srvAlive"

$listeners = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
if ($listeners) {
    foreach ($l in $listeners) {
        Write-Host "Port 3000      : LISTENING on $($l.LocalAddress):3000 (PID $($l.OwningProcess))" -ForegroundColor Green
    }
} else {
    Write-Host "Port 3000      : NOT LISTENING" -ForegroundColor Red
}

$lanIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.InterfaceAlias -notmatch "Loopback" -and $_.IPAddress -notmatch "^169\.254\." } |
    Select-Object -First 1 -ExpandProperty IPAddress)
if (-not $lanIp) { $lanIp = "192.168.31.76" }

foreach ($url in @("http://localhost:3000", "http://${lanIp}:3000")) {
    try {
        $resp = Invoke-WebRequest -Uri $url -TimeoutSec 3 -UseBasicParsing -ErrorAction Stop
        Write-Host "Health ($url) : HTTP $($resp.StatusCode)" -ForegroundColor Green
    } catch {
        Write-Host "Health ($url) : UNREACHABLE ($($_.Exception.Message))" -ForegroundColor Red
    }
}

$wifiProfile = Get-NetConnectionProfile -InterfaceAlias "Wi-Fi" -ErrorAction SilentlyContinue
if ($wifiProfile) {
    $color = if ($wifiProfile.NetworkCategory -eq "Private") { "Green" } else { "Yellow" }
    Write-Host "Wi-Fi Profile  : $($wifiProfile.Name) ($($wifiProfile.NetworkCategory))" -ForegroundColor $color
    if ($wifiProfile.NetworkCategory -ne "Private") {
        Write-Host "  TIP: For Android phone LAN access, set Wi-Fi to Private in Windows Settings -> Network & Internet -> Wi-Fi." -ForegroundColor Yellow
    }
}

Write-Host "Logs Directory : $LogsDir"
if (Test-Path $OutLog) {
    Write-Host "--- Recent stdout (last 5 lines) ---" -ForegroundColor Gray
    Get-Content $OutLog -Tail 5 -ErrorAction SilentlyContinue
}
if (Test-Path $ErrLog) {
    $errLines = Get-Content $ErrLog -Tail 5 -ErrorAction SilentlyContinue
    if ($errLines) {
        Write-Host "--- Recent stderr (last 5 lines) ---" -ForegroundColor Yellow
        $errLines
    }
}
