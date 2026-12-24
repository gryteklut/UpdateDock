#Requires -Version 5.1
# Hidden deferral: skip SlackTechnologies.Slack while it is open.
$env:WAU_APP_ID = 'SlackTechnologies.Slack'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'SlackTechnologies.Slack' -ProcessNames @('slack')
exit $LASTEXITCODE
