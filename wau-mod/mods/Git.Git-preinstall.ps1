#Requires -Version 5.1
# Hidden deferral: skip Git.Git while it is open.
$env:WAU_APP_ID = 'Git.Git'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Git.Git' -ProcessNames @('git-bash', 'git-gui')
exit $LASTEXITCODE
