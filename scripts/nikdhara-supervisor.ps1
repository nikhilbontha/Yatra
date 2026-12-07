param(
    [string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = "Continue"
Set-Location $ProjectRoot

$LogsDir = Join-Path $ProjectRoot "logs"
if (-not (Test-Path $LogsDir)) {
    New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
}

$SupPidFile = Join-Path $LogsDir "nikdhara-supervisor.pid"
$SrvPidFile = Join-Path $LogsDir "nikdhara-server.pid"
$OutLog = Join-Path $LogsDir "nikdhara-out.log"
$ErrLog = Join-Path $LogsDir "nikdhara-err.log"
$SupLog = Join-Path $LogsDir "nikdhara-supervisor.log"

$PID | Out-File -FilePath $SupPidFile -Encoding ascii -Force

function Write-SupLog {
    param([string]$Message)
    $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    "$ts [SUPERVISOR] $Message" | Out-File -FilePath $SupLog -Append -Encoding utf8
}

Write-SupLog "Supervisor started (PID: $PID) in $ProjectRoot"

$MaxRestartsInWindow = 5
$WindowMinutes = 10
$RestartTimestamps = New-Object System.Collections.Generic.List[datetime]

while ($true) {
    # Prune old restart timestamps outside window
    $cutoff = (Get-Date).AddMinutes(-$WindowMinutes)
    while ($RestartTimestamps.Count -gt 0 -and $RestartTimestamps[0] -lt $cutoff) {
        $RestartTimestamps.RemoveAt(0)
    }

    if ($RestartTimestamps.Count -ge $MaxRestartsInWindow) {
        Write-SupLog "ERROR: Server crashed $MaxRestartsInWindow times within $WindowMinutes minutes. Stopping supervisor to prevent infinite loop."
        break
    }

    # Check if port 3000 is already taken by an unrelated process
    $existing = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($existing) {
        Write-SupLog "ERROR: Port 3000 is already occupied by PID $($existing.OwningProcess). Aborting start."
        break
    }

    Write-SupLog "Starting Next.js dev server on 0.0.0.0:3000..."
    $nextBin = Join-Path $ProjectRoot "node_modules\next\dist\bin\next"
    $proc = Start-Process -FilePath "node" `
        -ArgumentList "`"$nextBin`" dev -H 0.0.0.0 -p 3000" `
        -WorkingDirectory $ProjectRoot `
        -WindowStyle Hidden `
        -RedirectStandardOutput $OutLog `
        -RedirectStandardError $ErrLog `
        -PassThru

    if (-not $proc) {
        Write-SupLog "ERROR: Failed to spawn node process."
        break
    }

    $proc.Id | Out-File -FilePath $SrvPidFile -Encoding ascii -Force
    Write-SupLog "Next.js server running (PID: $($proc.Id))"

    $proc.WaitForExit()
    $exitCode = $proc.ExitCode
    Write-SupLog "Next.js server (PID: $($proc.Id)) exited with code $exitCode."

    if (Test-Path $SrvPidFile) {
        Remove-Item $SrvPidFile -Force -ErrorAction SilentlyContinue
    }

    $RestartTimestamps.Add((Get-Date))
    $delaySec = [Math]::Min(30, 5 * $RestartTimestamps.Count)
    Write-SupLog "Restarting in $delaySec seconds (restart $($RestartTimestamps.Count)/$MaxRestartsInWindow)..."
    Start-Sleep -Seconds $delaySec
}

if (Test-Path $SupPidFile) {
    Remove-Item $SupPidFile -Force -ErrorAction SilentlyContinue
}
