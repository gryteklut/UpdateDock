#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Remove UpdateDock scheduled tasks and program files. Logs in ProgramData are retained unless -RemoveData is set.
#>
[CmdletBinding()]
param(
    [switch]$RemoveData
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

foreach ($name in @('UpdateDock-Worker', 'UpdateDock-Tray')) {
    $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if ($task) {
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
    }
}

$installRoot = Join-Path ${env:ProgramFiles} 'UpdateDock'
if (Test-Path $installRoot) {
    Remove-Item -LiteralPath $installRoot -Recurse -Force
}

if ($RemoveData) {
    $dataRoot = 'C:\ProgramData\UpdateDock'
    if (Test-Path $dataRoot) {
        Remove-Item -LiteralPath $dataRoot -Recurse -Force
    }
}

Write-Output 'UpdateDock uninstalled.'
exit 0
