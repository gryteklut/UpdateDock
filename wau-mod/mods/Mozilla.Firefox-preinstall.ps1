#Requires -Version 5.1
# Hidden deferral: skip Mozilla.Firefox while it is open.
$env:WAU_APP_ID = 'Mozilla.Firefox'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Mozilla.Firefox' -ProcessNames @('firefox')
exit $LASTEXITCODE
