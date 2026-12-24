#Requires -Version 5.1
# Hidden deferral: skip Adobe.Acrobat.Reader.32-bit while it is open.
$env:WAU_APP_ID = 'Adobe.Acrobat.Reader.32-bit'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Adobe.Acrobat.Reader.32-bit' -ProcessNames @('AcroRd32', 'Acrobat')
exit $LASTEXITCODE
