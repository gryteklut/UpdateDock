#Requires -Version 5.1
$exe = Join-Path ${env:ProgramFiles} 'UpdateDock\UpdateDock.exe'
$config = 'C:\ProgramData\UpdateDock\config.json'
if ((Test-Path -LiteralPath $exe) -and (Test-Path -LiteralPath $config)) {
    Write-Output 'UpdateDock WAU mod detected'
    exit 0
}
exit 1
