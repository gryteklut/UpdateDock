#Requires -Version 5.1
# Sample WAU pre-install mod: defer Chrome while it is open.
$env:WAU_APP_ID = 'Google.Chrome'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Google.Chrome' -ProcessNames @('chrome')
exit $LASTEXITCODE
