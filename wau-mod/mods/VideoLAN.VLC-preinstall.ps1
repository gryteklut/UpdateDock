#Requires -Version 5.1
# Hidden deferral: skip VideoLAN.VLC while it is open.
$env:WAU_APP_ID = 'VideoLAN.VLC'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'VideoLAN.VLC' -ProcessNames @('vlc')
exit $LASTEXITCODE
