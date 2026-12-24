#Requires -Version 5.1
# Hidden deferral: skip Microsoft.Teams while it is open.
$env:WAU_APP_ID = 'Microsoft.Teams'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Microsoft.Teams' -ProcessNames @('ms-teams', 'Teams')
exit $LASTEXITCODE
