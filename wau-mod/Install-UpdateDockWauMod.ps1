#Requires -Version 5.1
<#
.SYNOPSIS
    Install UpdateDock as a GUI mod on an existing Winget-AutoUpdate deployment.
.DESCRIPTION
    Layered config:
      1. HKLM Policies override local WAU registry values
      2. Optional central URL / WAU_ListPath for lists
      3. Upgrade-safe local config.json (created only when missing)
    Never overwrites WAU excluded_apps.txt or included_apps.txt.
#>
[CmdletBinding()]
param(
    [string]$SourceRoot = $PSScriptRoot,
    [string]$WauRoot,
    [string]$DataRoot = 'C:\ProgramData\UpdateDock',
    [string]$InstallRoot = $(Join-Path ${env:ProgramFiles} 'UpdateDock'),
    [switch]$KeepWauToasts,
    [switch]$SkipTask,
    [switch]$SkipRegistry
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-WauInstallRoot {
    param([string]$Override)
    if ($Override) { return $Override }
    foreach ($candidate in @(
        (Join-Path ${env:ProgramFiles} 'Winget-AutoUpdate'),
        'C:\ProgramData\Winget-AutoUpdate'
    )) {
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    throw 'Winget-AutoUpdate was not found. Install WAU before the UpdateDock GUI mod.'
}

function Get-WauRegistryValue {
    param([string]$Name)
    foreach ($key in @(
        'HKLM:\SOFTWARE\Policies\Romanitho\Winget-AutoUpdate',
        'HKLM:\SOFTWARE\Romanitho\Winget-AutoUpdate'
    )) {
        if (Test-Path -LiteralPath $key) {
            $item = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue
            if ($item -and ($item.PSObject.Properties.Name -contains $Name) -and $null -ne $item.$Name -and "$($item.$Name)" -ne '') {
                return $item.$Name
            }
        }
    }
    return $null
}

$wauRoot = Get-WauInstallRoot -Override $WauRoot
$listPath = Get-WauRegistryValue -Name 'WAU_ListPath'
$listRoot = $wauRoot
if ($listPath -and $listPath -notmatch '^https?://' -and (Test-Path -LiteralPath $listPath)) {
    $listRoot = if (Test-Path -LiteralPath $listPath -PathType Container) { $listPath } else { Split-Path $listPath -Parent }
}

$excludeFile = Join-Path $listRoot 'excluded_apps.txt'
$excludeBefore = if (Test-Path -LiteralPath $excludeFile) { Get-Content -LiteralPath $excludeFile -Raw } else { $null }

New-Item -ItemType Directory -Path $InstallRoot -Force | Out-Null
New-Item -ItemType Directory -Path $DataRoot -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $DataRoot 'signals') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $DataRoot 'logs') -Force | Out-Null

$payload = Join-Path $SourceRoot 'UpdateDock.exe'
if (-not (Test-Path -LiteralPath $payload)) {
    $payload = Join-Path (Split-Path $SourceRoot -Parent) 'app\src-tauri\target\release\UpdateDock.exe'
}
if (Test-Path -LiteralPath $payload) {
    Copy-Item -LiteralPath $payload -Destination (Join-Path $InstallRoot 'UpdateDock.exe') -Force
}

$configDest = Join-Path $DataRoot 'config.json'
if (-not (Test-Path -LiteralPath $configDest)) {
    $configSrc = Join-Path $SourceRoot 'config.json'
    $config = Get-Content -LiteralPath $configSrc -Raw | ConvertFrom-Json
    if ($config.centralConfigUrl) {
        try {
            $remote = Invoke-RestMethod -Uri $config.centralConfigUrl -TimeoutSec 15
            foreach ($prop in $remote.PSObject.Properties) {
                $config | Add-Member -NotePropertyName $prop.Name -NotePropertyValue $prop.Value -Force
            }
        } catch {
            Write-Warning "Central config URL unavailable: $($_.Exception.Message)"
        }
    }
    $config | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $configDest -Encoding UTF8
}

$modsDest = Join-Path $wauRoot 'mods'
New-Item -ItemType Directory -Path $modsDest -Force | Out-Null
Copy-Item -Path (Join-Path $SourceRoot 'mods\*.ps1') -Destination $modsDest -Force

if (-not $KeepWauToasts -and -not $SkipRegistry) {
    $localKey = 'HKLM:\SOFTWARE\Romanitho\Winget-AutoUpdate'
    if (-not (Test-Path -LiteralPath $localKey)) {
        New-Item -Path $localKey -Force | Out-Null
    }
    New-ItemProperty -LiteralPath $localKey -Name 'WAU_NotificationLevel' -Value 'None' -PropertyType String -Force | Out-Null
}

if (-not $SkipTask) {
    $exe = Join-Path $InstallRoot 'UpdateDock.exe'
    if (Test-Path -LiteralPath $exe) {
        $action = New-ScheduledTaskAction -Execute $exe
        $trigger = New-ScheduledTaskTrigger -AtLogOn
        Register-ScheduledTask -TaskName 'UpdateDock-Tray' -Action $action -Trigger $trigger -Force | Out-Null
    }
}

if ($null -ne $excludeBefore) {
    $excludeAfter = Get-Content -LiteralPath $excludeFile -Raw
    if ($excludeAfter -ne $excludeBefore) {
        throw 'WAU excluded_apps.txt changed during UpdateDock mod install.'
    }
}

Write-Output "UpdateDock WAU mod installed. Engine=WAU Root=$wauRoot"
