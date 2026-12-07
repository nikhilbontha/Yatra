$ErrorActionPreference = "Stop"
Write-Host "[NIKDHARA] Restarting development server..." -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "stop-nikdhara.ps1")
Start-Sleep -Seconds 1
& (Join-Path $PSScriptRoot "start-nikdhara.ps1")
