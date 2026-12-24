#Requires -Version 5.1
<#
.SYNOPSIS
    Bridge UpdateDock deferral choices into a WAU pre-install/upgrade mod.
.DESCRIPTION
    Reads C:\ProgramData\UpdateDock\signals\deferrals.json.
    Exit 0 = allow WAU to continue.
    Exit 1 = skip this upgrade for now (app open, deferred, or waiting for close).
    Never terminates a running process.
#>
[CmdletBinding()]
param(
    [string]$AppId = $env:WAU_APP_ID,
    [string]$DeferralPath = 'C:\ProgramData\UpdateDock\signals\deferrals.json',
    [string[]]$ProcessNames = @()
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-UpdateDockDeferral {
    param([string]$Path, [string]$PackageId)
    if (-not $PackageId -or -not (Test-Path -LiteralPath $Path)) { return $null }
    $raw = Get-Content -LiteralPath $Path -Raw -ErrorAction SilentlyContinue
    if (-not $raw) { return $null }
    $map = $raw | ConvertFrom-Json
    if ($null -eq $map) { return $null }
    $prop = $map.PSObject.Properties[$PackageId]
    if ($null -eq $prop) { return $null }
    return $prop.Value
}

function Test-UpdateDockAppRunning {
    param([string[]]$Names)
    foreach ($name in @($Names)) {
        if (-not $name) { continue }
        if (Get-Process -Name $name -ErrorAction SilentlyContinue) { return $true }
    }
    return $false
}

if (-not $AppId) { exit 0 }

$deferral = Get-UpdateDockDeferral -Path $DeferralPath -PackageId $AppId
$running = Test-UpdateDockAppRunning -Names $ProcessNames

$deferUntil = $null
$updateWhenClosed = $false
if ($deferral) {
    $untilProp = $deferral.PSObject.Properties['deferUntil']
    if ($untilProp) { $deferUntil = $untilProp.Value }
    $closedProp = $deferral.PSObject.Properties['updateWhenClosed']
    if ($closedProp) { $updateWhenClosed = [bool]$closedProp.Value }
}

if ($deferUntil) {
    $until = [datetime]::Parse([string]$deferUntil).ToUniversalTime()
    if ($until -gt [datetime]::UtcNow) { exit 1 }
}

if ($running) {
    if ($updateWhenClosed) { exit 1 }
    if (-not $deferral) { exit 1 }
}

exit 0
