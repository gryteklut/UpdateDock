#Requires -Version 5.1
# Hidden deferral: skip Notepad++.Notepad++ while it is open.
$env:WAU_APP_ID = 'Notepad++.Notepad++'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Notepad++.Notepad++' -ProcessNames @('notepad++')
exit $LASTEXITCODE
