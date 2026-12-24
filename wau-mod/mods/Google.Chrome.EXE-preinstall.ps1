#Requires -Version 5.1
# Hidden deferral: skip Google.Chrome.EXE while it is open.
$env:WAU_APP_ID = 'Google.Chrome.EXE'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Google.Chrome.EXE' -ProcessNames @('chrome')
exit $LASTEXITCODE
