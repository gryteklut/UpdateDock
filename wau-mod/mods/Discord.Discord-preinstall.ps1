#Requires -Version 5.1
# Hidden deferral: skip Discord.Discord while it is open.
$env:WAU_APP_ID = 'Discord.Discord'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Discord.Discord' -ProcessNames @('Discord')
exit $LASTEXITCODE
