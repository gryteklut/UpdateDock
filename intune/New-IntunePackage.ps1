#Requires -Version 5.1
<#
.SYNOPSIS
    Stage an Intune Win32 payload and, when IntuneWinAppUtil.exe is available, produce a .intunewin.
.PARAMETER OutputDir
    Folder for staged files and optional .intunewin output.
.PARAMETER IntuneWinAppUtil
    Path to Microsoft Win32 Content Prep Tool.
#>
[CmdletBinding()]
param(
    [string]$OutputDir = (Join-Path $PSScriptRoot 'out'),
    [string]$IntuneWinAppUtil
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path $PSScriptRoot -Parent
$stage = Join-Path $OutputDir 'stage'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stage 'worker') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stage 'intune') -Force | Out-Null

Copy-Item (Join-Path $repoRoot 'worker\*') (Join-Path $stage 'worker') -Recurse -Force
Copy-Item (Join-Path $PSScriptRoot '*.ps1') (Join-Path $stage 'intune') -Force

$desktop = Join-Path $repoRoot 'app\src-tauri\target\release\UpdateDock.exe'
if (-not (Test-Path $desktop)) {
    $desktop = Join-Path $repoRoot 'app\src-tauri\target\release\updatedock.exe'
}
if (Test-Path $desktop) {
    New-Item -ItemType Directory -Path (Join-Path $stage 'app-payload') -Force | Out-Null
    Copy-Item $desktop (Join-Path $stage 'app-payload\UpdateDock.exe') -Force
}

$zip = Join-Path $OutputDir 'UpdateDock-Intune.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force
Write-Output "Staged payload: $stage"
Write-Output "Zip: $zip"

if (-not $IntuneWinAppUtil) {
    $candidates = @(
        (Join-Path $PSScriptRoot 'IntuneWinAppUtil.exe'),
        (Join-Path $env:ProgramFiles 'Microsoft Intune Win32 Content Prep Tool\IntuneWinAppUtil.exe')
    )
    $IntuneWinAppUtil = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}

if ($IntuneWinAppUtil) {
    $setup = Join-Path $stage 'intune\Install-UpdateDock.ps1'
    & $IntuneWinAppUtil -c $stage -s $setup -o $OutputDir -q
    Write-Output "Intune package written to $OutputDir"
} else {
    Write-Output 'IntuneWinAppUtil.exe not found. Upload the staged folder or zip, then wrap with the Content Prep Tool.'
    Write-Output 'Install command:   powershell.exe -ExecutionPolicy Bypass -File intune\Install-UpdateDock.ps1'
    Write-Output 'Uninstall command: powershell.exe -ExecutionPolicy Bypass -File intune\Uninstall-UpdateDock.ps1'
    Write-Output 'Detection:         Use custom detection script intune\Detect-UpdateDock.ps1'
}

exit 0
