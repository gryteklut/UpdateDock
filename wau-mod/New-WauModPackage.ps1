#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$OutputDir = (Join-Path $PSScriptRoot 'out')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$stage = Join-Path $OutputDir 'stage'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stage 'mods') -Force | Out-Null

Copy-Item (Join-Path $PSScriptRoot 'Install-UpdateDockWauMod.ps1') $stage -Force
Copy-Item (Join-Path $PSScriptRoot 'Detect-UpdateDockWauMod.ps1') $stage -Force
Copy-Item (Join-Path $PSScriptRoot 'config.json') $stage -Force
Copy-Item (Join-Path $PSScriptRoot 'mods\*') (Join-Path $stage 'mods') -Force

$desktop = Join-Path (Split-Path $PSScriptRoot -Parent) 'app\src-tauri\target\release\UpdateDock.exe'
if (Test-Path -LiteralPath $desktop) {
    Copy-Item $desktop (Join-Path $stage 'UpdateDock.exe') -Force
}

$zip = Join-Path $OutputDir 'UpdateDock-WAU-Mod.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force
Write-Output "WAU mod package: $zip"
