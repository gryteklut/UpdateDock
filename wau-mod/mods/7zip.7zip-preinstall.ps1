#Requires -Version 5.1
# Hidden deferral: skip 7zip.7zip while it is open.
$env:WAU_APP_ID = '7zip.7zip'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId '7zip.7zip' -ProcessNames @('7zFM', '7zG')
exit $LASTEXITCODE
