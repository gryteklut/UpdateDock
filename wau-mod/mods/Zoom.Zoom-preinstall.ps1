#Requires -Version 5.1
# Hidden deferral: skip Zoom.Zoom while it is open.
$env:WAU_APP_ID = 'Zoom.Zoom'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Zoom.Zoom' -ProcessNames @('Zoom')
exit $LASTEXITCODE
