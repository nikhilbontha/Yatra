$ErrorActionPreference = "Continue"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$LogsDir = Join-Path $ProjectRoot "logs"
$SupPidFile = Join-Path $LogsDir "nikdhara-supervisor.pid"
$SrvPidFile = Join-Path $LogsDir "nikdhara-server.pid"

$stoppedAny = $false

function Stop-PidSafely {
    param([string]$PidPath, [string]$Label)
    if (Test-Path $PidPath) {
        $rawPid = (Get-Content $PidPath -ErrorAction SilentlyContinue | Select-Object -First 1)
        if ($rawPid -and ($rawPid -match '^\d+$')) {
            $proc = Get-Process -Id ([int]$rawPid) -ErrorAction SilentlyContinue
            if ($proc) {
                Write-Host "[NIKDHARA] Stopping $Label (PID: $rawPid, $($proc.ProcessName))..." -ForegroundColor Cyan
                Stop-Process -Id ([int]$rawPid) -Force -ErrorAction SilentlyContinue
                $script:stoppedAny = $true
            }
        }
        Remove-Item $PidPath -Force -ErrorAction SilentlyContinue
    }
}

# Stop supervisor first so it doesn't respawn Next.js
Stop-PidSafely -PidPath $SupPidFile -Label "Supervisor"
Stop-PidSafely -PidPath $SrvPidFile -Label "Next.js Server"

# Also check if a NIKDHARA node process from this workspace still holds port 3000
Start-Sleep -Milliseconds 500
$portListener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($portListener) {
    $ownerPid = $portListener.OwningProcess
    $cim = Get-CimInstance Win32_Process -Filter "ProcessId = $ownerPid" -ErrorAction SilentlyContinue
    if ($cim -and $cim.CommandLine -and ($cim.CommandLine -match [regex]::Escape($ProjectRoot) -or $cim.CommandLine -match "next\\dist\\bin\\next|next-server")) {
        Write-Host "[NIKDHARA] Stopping remaining NIKDHARA Next.js process on port 3000 (PID: $ownerPid)..." -ForegroundColor Cyan
        Stop-Process -Id $ownerPid -Force -ErrorAction SilentlyContinue
        $stoppedAny = $true
    } else {
        Write-Host "[NIKDHARA] Port 3000 is held by PID $ownerPid which does not look like NIKDHARA; leaving it untouched." -ForegroundColor Yellow
    }
}

if ($stoppedAny) {
    Write-Host "[NIKDHARA] Stopped." -ForegroundColor Green
} else {
    Write-Host "[NIKDHARA] No running NIKDHARA server process found." -ForegroundColor Gray
}
