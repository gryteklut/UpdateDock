#Requires -Version 5.1
# Hidden deferral: skip Spotify.Spotify while it is open.
$env:WAU_APP_ID = 'Spotify.Spotify'
& (Join-Path $PSScriptRoot '_UpdateDock-DeferHelper.ps1') -AppId 'Spotify.Spotify' -ProcessNames @('Spotify')
exit $LASTEXITCODE
