#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Install UpdateDock as a SYSTEM scheduled task with locked-down ProgramData ACLs.
.DESCRIPTION
    Intended for Microsoft Intune Win32 app deployment (install command):
      powershell.exe -ExecutionPolicy Bypass -File Install-UpdateDock.ps1
#>
[CmdletBinding()]
param(
    [string]$SourceRoot = $PSScriptRoot
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$installRoot = Join-Path ${env:ProgramFiles} 'UpdateDock'
$dataRoot    = 'C:\ProgramData\UpdateDock'
$logsRoot    = Join-Path $dataRoot 'logs'
$signalsRoot = Join-Path $dataRoot 'signals'
$taskName    = 'UpdateDock-Worker'
$workerSrc   = Join-Path (Split-Path $SourceRoot -Parent) 'worker'
if (-not (Test-Path (Join-Path $workerSrc 'UpdateDock.Worker.ps1'))) {
    $workerSrc = Join-Path $SourceRoot 'worker'
}
if (-not (Test-Path (Join-Path $workerSrc 'UpdateDock.Worker.ps1'))) {
    throw "Worker payload not found next to the installer."
}

New-Item -ItemType Directory -Path $installRoot -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $installRoot 'worker') -Force | Out-Null
Copy-Item -Path (Join-Path $workerSrc '*') -Destination (Join-Path $installRoot 'worker') -Recurse -Force

# Optional desktop payload
$appSrc = Join-Path (Split-Path $SourceRoot -Parent) 'app-payload'
if (Test-Path $appSrc) {
    Copy-Item -Path (Join-Path $appSrc '*') -Destination $installRoot -Recurse -Force
}

foreach ($dir in @($dataRoot, $logsRoot, $signalsRoot)) {
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
}

$configDest = Join-Path $dataRoot 'config.json'
if (-not (Test-Path $configDest)) {
    Copy-Item (Join-Path $installRoot 'worker\config.json') $configDest -Force
}

function Set-UpdateDockAcl {
    param(
        [Parameter(Mandatory)][string]$Path,
        [switch]$UsersWrite
    )
    $acl = New-Object System.Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $system = New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-18'
    $admins = New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-32-544'
    $users  = New-Object System.Security.Principal.SecurityIdentifier 'S-1-5-32-545'
    $inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
    $prop = [System.Security.AccessControl.PropagationFlags]::None
    $allow = [System.Security.AccessControl.AccessControlType]::Allow

    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($system, 'FullControl', $inherit, $prop, $allow)))
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($admins, 'FullControl', $inherit, $prop, $allow)))
    if ($UsersWrite) {
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($users, 'Modify', $inherit, $prop, $allow)))
    } else {
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($users, 'ReadAndExecute', $inherit, $prop, $allow)))
    }
    Set-Acl -LiteralPath $Path -AclObject $acl
}

Set-UpdateDockAcl -Path $dataRoot
Set-UpdateDockAcl -Path $logsRoot
Set-UpdateDockAcl -Path $signalsRoot -UsersWrite

# SYSTEM scheduled task: startup + interval from config (default 4h)
$pwsh = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$worker = Join-Path $installRoot 'worker\UpdateDock.Worker.ps1'
$arg = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$worker`""

$action = New-ScheduledTaskAction -Execute $pwsh -Argument $arg
$startup = New-ScheduledTaskTrigger -AtStartup
$intervalHours = 4
try {
    $cfg = Get-Content $configDest -Raw | ConvertFrom-Json
    if ($cfg.schedule.intervalHours) { $intervalHours = [int]$cfg.schedule.intervalHours }
} catch {}
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours $intervalHours) -RepetitionDuration ([TimeSpan]::MaxValue)
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($startup, $repeat) -Principal $principal -Settings $settings -Force | Out-Null

# Logon task for the tray/desktop app when the binary is present
$desktopExe = Join-Path $installRoot 'UpdateDock.exe'
if (Test-Path $desktopExe) {
    $uiTask = 'UpdateDock-Tray'
    $uiAction = New-ScheduledTaskAction -Execute $desktopExe
    $uiTrigger = New-ScheduledTaskTrigger -AtLogOn
    $uiPrincipal = New-ScheduledTaskPrincipal -GroupId 'Users' -RunLevel Limited
    Register-ScheduledTask -TaskName $uiTask -Action $uiAction -Trigger $uiTrigger -Principal $uiPrincipal -Force | Out-Null
}

# Seed initial state so the UI has something to read immediately
$statePath = Join-Path $dataRoot 'state.json'
if (-not (Test-Path $statePath)) {
    $seed = [pscustomobject]@{
        schemaVersion = 1
        generatedAt   = [datetime]::UtcNow.ToString('o')
        machine       = $env:COMPUTERNAME
        overallStatus = 'checking'
        lastCheckAt   = $null
        lastSuccessAt = $null
        wingetPath    = $null
        policySnapshot = $null
        queue = @(); waiting = @(); history = @()
        summary = [pscustomobject]@{ pending = 0; updating = 0; waiting = 0; updated = 0; failed = 0 }
    }
    ($seed | ConvertTo-Json -Depth 6) | Set-Content -LiteralPath $statePath -Encoding UTF8
}

Start-ScheduledTask -TaskName $taskName
Write-Output "UpdateDock installed. Task=$taskName Data=$dataRoot"
exit 0
