$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$LogsDir = Join-Path $ProjectRoot "logs"
$SupPidFile = Join-Path $LogsDir "nikdhara-supervisor.pid"
$SrvPidFile = Join-Path $LogsDir "nikdhara-server.pid"
$SupervisorScript = Join-Path $PSScriptRoot "nikdhara-supervisor.ps1"

if (-not (Test-Path $LogsDir)) {
    New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
}

# 1. Check if port 3000 is already occupied
$portListener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($portListener) {
    $ownerPid = $portListener.OwningProcess
    $procInfo = Get-Process -Id $ownerPid -ErrorAction SilentlyContinue
    Write-Host "[NIKDHARA] Port 3000 is already occupied by PID $ownerPid ($($procInfo.ProcessName))." -ForegroundColor Yellow
    Write-Host "           Run .\scripts\status-nikdhara.ps1 to inspect or .\scripts\stop-nikdhara.ps1 if it is NIKDHARA."
    exit 0
}

# 2. Check if supervisor PID already alive
if (Test-Path $SupPidFile) {
    $oldSupPid = (Get-Content $SupPidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($oldSupPid -and (Get-Process -Id $oldSupPid -ErrorAction SilentlyContinue)) {
        Write-Host "[NIKDHARA] Supervisor is already running (PID: $oldSupPid)." -ForegroundColor Yellow
        exit 0
    }
    Remove-Item $SupPidFile -Force -ErrorAction SilentlyContinue
}

# 3. Launch detached supervisor outside the current terminal/job object
Write-Host "[NIKDHARA] Starting persistent development server on 0.0.0.0:3000..." -ForegroundColor Cyan
$cmdLine = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$SupervisorScript`" -ProjectRoot `"$ProjectRoot`""
$supPid = $null
try {
    $cimRes = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = $cmdLine
        CurrentDirectory = $ProjectRoot
    }
    if ($cimRes.ReturnValue -eq 0 -and $cimRes.ProcessId) {
        $supPid = $cimRes.ProcessId
    }
} catch {
    # Fallback below
}
if (-not $supPid) {
    $supProc = Start-Process -FilePath "powershell.exe" `
        -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$SupervisorScript`" -ProjectRoot `"$ProjectRoot`"" `
        -WorkingDirectory $ProjectRoot `
        -WindowStyle Hidden `
        -PassThru
    $supPid = $supProc.Id
}

# Wait up to 25s for port 3000 to respond
$ready = $false
for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Seconds 1
    try {
        $resp = Invoke-WebRequest -Uri "http://localhost:3000" -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
        if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500) {
            $ready = $true
            break
        }
    } catch {
        # keep waiting
    }
}

$lanIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.InterfaceAlias -notmatch "Loopback" -and $_.IPAddress -notmatch "^169\.254\." } |
    Select-Object -First 1 -ExpandProperty IPAddress)
if (-not $lanIp) { $lanIp = "192.168.31.76" }

$srvPid = if (Test-Path $SrvPidFile) { Get-Content $SrvPidFile -ErrorAction SilentlyContinue | Select-Object -First 1 } else { "pending" }

if ($ready) {
    Write-Host "[NIKDHARA] Server is LIVE and listening on 0.0.0.0:3000" -ForegroundColor Green
} else {
    Write-Host "[NIKDHARA] Supervisor launched (PID: $supPid), still warming up..." -ForegroundColor Yellow
}

Write-Host "  Supervisor PID : $supPid"
Write-Host "  Server PID     : $srvPid"
Write-Host "  Local URL      : http://localhost:3000"
Write-Host "  LAN Mobile URL : http://${lanIp}:3000"
Write-Host "  Logs Directory : $LogsDir"
