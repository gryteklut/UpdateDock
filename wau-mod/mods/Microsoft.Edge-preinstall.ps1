#Requires -Version 5.1
# Hidden deferral: skip Microsoft.Edge while it is open.
$env:WAU_APP_ID = 'Microsoft.Edge'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Microsoft.Edge' -ProcessNames @('msedge')
exit $LASTEXITCODE
