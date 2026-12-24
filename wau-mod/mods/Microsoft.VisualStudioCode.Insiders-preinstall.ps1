#Requires -Version 5.1
# Hidden deferral: skip Microsoft.VisualStudioCode.Insiders while it is open.
$env:WAU_APP_ID = 'Microsoft.VisualStudioCode.Insiders'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Microsoft.VisualStudioCode.Insiders' -ProcessNames @('Code - Insiders')
exit $LASTEXITCODE
