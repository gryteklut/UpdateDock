#Requires -Version 5.1
<#
.SYNOPSIS
    Intune Win32 detection script. Exit 0 + STDOUT means detected.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$worker = Join-Path ${env:ProgramFiles} 'UpdateDock\worker\UpdateDock.Worker.ps1'
$task = Get-ScheduledTask -TaskName 'UpdateDock-Worker' -ErrorAction SilentlyContinue
$data = 'C:\ProgramData\UpdateDock\config.json'

if ((Test-Path -LiteralPath $worker) -and $task -and (Test-Path -LiteralPath $data)) {
    Write-Output 'UpdateDock detected'
    exit 0
}

exit 1
