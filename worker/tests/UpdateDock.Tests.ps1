#Requires -Version 5.1
BeforeAll {
    $script:Module = Join-Path (Split-Path $PSScriptRoot -Parent) 'UpdateDock.Common.psm1'
    Import-Module $script:Module -Force
    $script:TempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("updatedock-test-" + [guid]::NewGuid().ToString('n'))
}

AfterAll {
    if (Test-Path $script:TempRoot) {
        Remove-Item -LiteralPath $script:TempRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Describe 'Policy allowlist / blocklist' {
    It 'allows packages that are not on the blocklist' {
        $policy = [pscustomobject]@{
            mode = 'blocklist'
            allowlist = @()
            blocklist = @('Microsoft.WindowsStore')
        }
        Test-UpdateDockPackageAllowed -PackageId 'Mozilla.Firefox' -Policy $policy | Should -BeTrue
        Test-UpdateDockPackageAllowed -PackageId 'Microsoft.WindowsStore' -Policy $policy | Should -BeFalse
    }

    It 'honours allowlist mode' {
        $policy = [pscustomobject]@{
            mode = 'allowlist'
            allowlist = @('Mozilla.Firefox', 'Google.Chrome')
            blocklist = @()
        }
        Test-UpdateDockPackageAllowed -PackageId 'Mozilla.Firefox' -Policy $policy | Should -BeTrue
        Test-UpdateDockPackageAllowed -PackageId 'VideoLAN.VLC' -Policy $policy | Should -BeFalse
    }
}

Describe 'Process map' {
    It 'maps Chrome and Firefox to known process names' {
        (Get-UpdateDockProcessNames -PackageId 'Google.Chrome') -contains 'chrome' | Should -BeTrue
        (Get-UpdateDockProcessNames -PackageId 'Mozilla.Firefox') -contains 'firefox' | Should -BeTrue
    }
}

Describe 'Winget table parser' {
    It 'parses a standard winget upgrade table' {
        $text = @"
Name                 Id                           Version      Available    Source
---------------------------------------------------------------------------------
Mozilla Firefox      Mozilla.Firefox              133.0        134.0        winget
Google Chrome        Google.Chrome                131.0.6778.86 132.0.6834.84 winget
2 upgrades available.
"@
        $rows = @(ConvertFrom-UpdateDockWingetTable -Text $text)
        $rows.Count | Should -Be 2
        $rows[0].Id | Should -Be 'Mozilla.Firefox'
        $rows[0].AvailableVersion | Should -Be '134.0'
        $rows[1].Id | Should -Be 'Google.Chrome'
    }
}

Describe 'Atomic state write' {
    It 'writes readable JSON without leaving a temp file' {
        $paths = Initialize-UpdateDockDirectories -Root $script:TempRoot
        $state = New-UpdateDockState -OverallStatus 'up_to_date' -WingetPath 'C:\winget.exe'
        Write-UpdateDockAtomicJson -Path $paths.State -Object $state
        Test-Path $paths.State | Should -BeTrue
        $read = Read-UpdateDockJson -Path $paths.State
        $read.overallStatus | Should -Be 'up_to_date'
        $read.schemaVersion | Should -Be 1
        @(Get-ChildItem $paths.Root -Filter '*.tmp').Count | Should -Be 0
    }
}

Describe 'Overall status' {
    It 'reports updating when the queue is active' {
        $q = @([pscustomobject]@{ status = 'downloading' })
        Get-UpdateDockOverallStatus -Queue $q -Waiting @() -History @() | Should -Be 'updating'
    }
    It 'keeps updating while a completed row is still on screen' {
        $q = @([pscustomobject]@{ status = 'completed' })
        Get-UpdateDockOverallStatus -Queue $q -Waiting @() -History @() | Should -Be 'updating'
    }
    It 'reports waiting when apps are open' {
        $w = @([pscustomobject]@{ packageId = 'Google.Chrome' })
        Get-UpdateDockOverallStatus -Queue @() -Waiting $w -History @() | Should -Be 'waiting'
    }
    It 'reports up_to_date when idle' {
        Get-UpdateDockOverallStatus -Queue @() -Waiting @() -History @() | Should -Be 'up_to_date'
    }
}

Describe 'Hidden deferral default' {
    It 'treats missing hiddenDeferral as enabled' {
        $paths = Initialize-UpdateDockDirectories -Root $script:TempRoot
        $cfg = Get-UpdateDockDefaultConfig
        $cfg.policy.PSObject.Properties.Remove('hiddenDeferral')
        Write-UpdateDockAtomicJson -Path $paths.Config -Object $cfg
        $loaded = Get-UpdateDockConfig -Root $paths.Root
        $loaded.policy.hiddenDeferral | Should -BeTrue
    }

    It 'hides automatic waiting items from visible status' {
        $waiting = @(
            [pscustomobject]@{ packageId = 'Google.Chrome'; hidden = $true }
            [pscustomobject]@{ packageId = 'Mozilla.Firefox'; hidden = $false }
        )
        $visible = @(Get-UpdateDockVisibleWaiting -Waiting $waiting)
        $visible.Count | Should -Be 1
        $visible[0].packageId | Should -Be 'Mozilla.Firefox'
        Get-UpdateDockOverallStatus -Queue @() -Waiting @(Get-UpdateDockVisibleWaiting -Waiting @($waiting[0])) -History @() | Should -Be 'up_to_date'
    }
}

Describe 'killRunningApps is forced off' {
    It 'never honours a tampered kill flag' {
        $paths = Initialize-UpdateDockDirectories -Root $script:TempRoot
        $cfg = Get-UpdateDockDefaultConfig
        $cfg.policy.killRunningApps = $true
        Write-UpdateDockAtomicJson -Path $paths.Config -Object $cfg
        $loaded = Get-UpdateDockConfig -Root $paths.Root
        $loaded.policy.killRunningApps | Should -BeFalse
    }
}
