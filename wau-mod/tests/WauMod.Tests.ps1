#Requires -Version 5.1
BeforeAll {
    $script:ModRoot = Split-Path $PSScriptRoot -Parent
    $script:TempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("updatedock-wau-" + [guid]::NewGuid().ToString('n'))
    New-Item -ItemType Directory -Path $script:TempRoot -Force | Out-Null
}

AfterAll {
    if (Test-Path $script:TempRoot) {
        Remove-Item -LiteralPath $script:TempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Describe 'WAU mod install' {
    It 'creates upgrade-safe config and leaves excluded_apps.txt unchanged' {
        $wau = Join-Path $script:TempRoot 'wau'
        $data = Join-Path $script:TempRoot 'data'
        $install = Join-Path $script:TempRoot 'app'
        New-Item -ItemType Directory -Path $wau -Force | Out-Null
        Set-Content -LiteralPath (Join-Path $wau 'excluded_apps.txt') -Value "Microsoft.Teams`nGoogle.Chrome`nDocker.DockerDesktop"
        $before = Get-Content -LiteralPath (Join-Path $wau 'excluded_apps.txt') -Raw

        & (Join-Path $script:ModRoot 'Install-UpdateDockWauMod.ps1') -SourceRoot $script:ModRoot -WauRoot $wau -DataRoot $data -InstallRoot $install -SkipTask -SkipRegistry

        Test-Path (Join-Path $data 'config.json') | Should -BeTrue
        Test-Path (Join-Path $wau 'mods\_UpdateDock-DeferHelper.ps1') | Should -BeTrue
        (Get-Content -LiteralPath (Join-Path $wau 'excluded_apps.txt') -Raw) | Should -Be $before

        Set-Content -LiteralPath (Join-Path $data 'config.json') -Value '{"schemaVersion":1,"engine":"wau","kept":true}'
        & (Join-Path $script:ModRoot 'Install-UpdateDockWauMod.ps1') -SourceRoot $script:ModRoot -WauRoot $wau -DataRoot $data -InstallRoot $install -SkipTask -SkipRegistry
        (Get-Content -LiteralPath (Join-Path $data 'config.json') -Raw) | Should -Match 'kept'
    }
}

Describe 'Defer helper' {
    It 'skips when a deferral is still active' {
        $deferrals = Join-Path $script:TempRoot 'deferrals.json'
        $until = [datetime]::UtcNow.AddHours(1).ToString('o')
        @{ 'Google.Chrome' = @{ deferUntil = $until; deferCount = 1; updateWhenClosed = $false } } |
            ConvertTo-Json -Depth 4 |
            Set-Content -LiteralPath $deferrals
        $helper = Join-Path $script:ModRoot 'mods\_UpdateDock-DeferHelper.ps1'
        $pwsh = (Get-Process -Id $PID).Path
        & $pwsh -NoProfile -File $helper -AppId 'Google.Chrome' -DeferralPath $deferrals
        $LASTEXITCODE | Should -Be 1
    }

    It 'silently skips when the mapped app is open' {
        $deferrals = Join-Path $script:TempRoot 'open-deferrals.json'
        '{}' | Set-Content -LiteralPath $deferrals
        $helper = Join-Path $script:ModRoot 'mods\_UpdateDock-DeferHelper.ps1'
        $pwsh = (Get-Process -Id $PID).Path
        $self = [System.Diagnostics.Process]::GetCurrentProcess().ProcessName
        & $pwsh -NoProfile -File $helper -AppId 'Google.Chrome' -DeferralPath $deferrals -ProcessNames @($self)
        $LASTEXITCODE | Should -Be 1
    }

    It 'allows the upgrade when no deferral is recorded and the app is closed' {
        $deferrals = Join-Path $script:TempRoot 'empty-deferrals.json'
        '{}' | Set-Content -LiteralPath $deferrals
        $helper = Join-Path $script:ModRoot 'mods\_UpdateDock-DeferHelper.ps1'
        $pwsh = (Get-Process -Id $PID).Path
        & $pwsh -NoProfile -File $helper -AppId 'Google.Chrome' -DeferralPath $deferrals -ProcessNames @('updatedock-not-running')
        $LASTEXITCODE | Should -Be 0
    }
}

Describe 'Lean package' {
    It 'does not ship uninstall boilerplate' {
        Test-Path (Join-Path $script:ModRoot 'Uninstall-UpdateDockWauMod.ps1') | Should -BeFalse
        Get-ChildItem $script:ModRoot -Filter '*Uninstall*' -Recurse | Should -BeNullOrEmpty
    }
}
