#Requires -Version 5.1
# Hidden deferral: skip Microsoft.VisualStudioCode while it is open.
$env:WAU_APP_ID = 'Microsoft.VisualStudioCode'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Microsoft.VisualStudioCode' -ProcessNames @('Code')
exit $LASTEXITCODE
