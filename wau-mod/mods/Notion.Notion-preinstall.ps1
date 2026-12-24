#Requires -Version 5.1
# Hidden deferral: skip Notion.Notion while it is open.
$env:WAU_APP_ID = 'Notion.Notion'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Notion.Notion' -ProcessNames @('Notion')
exit $LASTEXITCODE
