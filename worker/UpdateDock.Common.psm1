#Requires -Version 5.1
<#
.SYNOPSIS
    Shared UpdateDock helpers: paths, winget discovery, policy, state I/O, process detection.
.NOTES
    Designed for Windows PowerShell 5.1 and PowerShell 7. SYSTEM-safe.
#>

Set-StrictMode -Version Latest

$script:UpdateDockRoot     = 'C:\ProgramData\UpdateDock'
$script:UpdateDockLogs     = 'C:\ProgramData\UpdateDock\logs'
$script:UpdateDockSignals  = 'C:\ProgramData\UpdateDock\signals'
$script:UpdateDockState    = 'C:\ProgramData\UpdateDock\state.json'
$script:UpdateDockConfig   = 'C:\ProgramData\UpdateDock\config.json'
$script:UpdateDockSignal   = 'C:\ProgramData\UpdateDock\signals\user-actions.json'

# Known package -> process names. Never used to kill; only to defer.
$script:ProcessMap = @{
    'Google.Chrome'                       = @('chrome')
    'Google.Chrome.EXE'                   = @('chrome')
    'Mozilla.Firefox'                     = @('firefox')
    'Microsoft.Edge'                      = @('msedge')
    'Microsoft.VisualStudioCode'          = @('Code')
    'Microsoft.VisualStudioCode.Insiders' = @('Code - Insiders')
    'VideoLAN.VLC'                        = @('vlc')
    'Notepad++.Notepad++'                 = @('notepad++')
    '7zip.7zip'                           = @('7zFM', '7zG')
    'Adobe.Acrobat.Reader.64-bit'         = @('AcroRd32', 'Acrobat')
    'Adobe.Acrobat.Reader.32-bit'         = @('AcroRd32', 'Acrobat')
    'Git.Git'                             = @('git-bash', 'git-gui')
    'SlackTechnologies.Slack'             = @('slack')
    'Zoom.Zoom'                           = @('Zoom')
    'Microsoft.Teams'                     = @('ms-teams', 'Teams')
    'Spotify.Spotify'                     = @('Spotify')
    'Discord.Discord'                     = @('Discord')
    'Notion.Notion'                       = @('Notion')
}

function Get-UpdateDockPaths {
    [CmdletBinding()]
    param(
        [string]$Root
    )
    if (-not $Root) {
        if ($env:UPDATEDOCK_DATA) { $Root = $env:UPDATEDOCK_DATA }
        else { $Root = $script:UpdateDockRoot }
    }
    [pscustomobject]@{
        Root    = $Root
        Logs    = Join-Path $Root 'logs'
        Signals = Join-Path $Root 'signals'
        State   = Join-Path $Root 'state.json'
        Config  = Join-Path $Root 'config.json'
        Signal  = Join-Path (Join-Path $Root 'signals') 'user-actions.json'
    }
}

function Initialize-UpdateDockDirectories {
    [CmdletBinding()]
    param([string]$Root)
    $p = Get-UpdateDockPaths -Root $Root
    foreach ($dir in @($p.Root, $p.Logs, $p.Signals)) {
        if (-not (Test-Path -LiteralPath $dir)) {
            New-Item -ItemType Directory -Path $dir -Force | Out-Null
        }
    }
    return $p
}

function Find-UpdateDockWinget {
    <#
    .SYNOPSIS
        Locate winget.exe in SYSTEM context via DesktopAppInstaller package path.
        SYSTEM cannot rely on the user WindowsApps execution alias.
    #>
    [CmdletBinding()]
    param()

    $programFiles = ${env:ProgramFiles}
    if (-not $programFiles) { $programFiles = 'C:\Program Files' }

    $windowsApps = Join-Path $programFiles 'WindowsApps'
    if (Test-Path -LiteralPath $windowsApps) {
        $pattern = Join-Path $windowsApps 'Microsoft.DesktopAppInstaller_*_*__8wekyb3d8bbwe'
        $packages = @(Get-Item -Path $pattern -ErrorAction SilentlyContinue)
        $packages = $packages | Sort-Object {
            if ($_.Name -match 'Microsoft\.DesktopAppInstaller_([0-9.]+)_') {
                try { [version]$Matches[1] } catch { [version]'0.0' }
            } else {
                [version]'0.0'
            }
        } -Descending

        foreach ($pkg in $packages) {
            $exe = Join-Path $pkg.FullName 'winget.exe'
            if (Test-Path -LiteralPath $exe) {
                return $exe
            }
        }
    }

    # Appx fallback (works when the current identity can enumerate packages)
    try {
        $appx = Get-AppxPackage -AllUsers -Name 'Microsoft.DesktopAppInstaller' -ErrorAction Stop |
            Sort-Object Version -Descending |
            Select-Object -First 1
        if ($appx -and $appx.InstallLocation) {
            $exe = Join-Path $appx.InstallLocation 'winget.exe'
            if (Test-Path -LiteralPath $exe) { return $exe }
        }
    } catch {
        # SYSTEM may lack Appx cmdlets in constrained sessions; path scan above is primary.
    }

    $cmd = Get-Command 'winget.exe' -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -and (Test-Path -LiteralPath $cmd.Source)) {
        return $cmd.Source
    }

    return $null
}

function Read-UpdateDockJson {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Path
    )
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
    return $raw | ConvertFrom-Json
}

function Write-UpdateDockAtomicJson {
    <#
    .SYNOPSIS
        Write JSON via temp file + replace so readers never observe a partial document.
    #>
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Path,
        [Parameter(Mandatory)]$Object
    )
    $dir = Split-Path -Parent $Path
    if (-not (Test-Path -LiteralPath $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    $json = $Object | ConvertTo-Json -Depth 12
    $tmp = "$Path.$PID.tmp"
    $utf8 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($tmp, $json, $utf8)
    if (Test-Path -LiteralPath $Path) {
        $bak = "$Path.bak"
        [System.IO.File]::Replace($tmp, $Path, $bak, $true)
        if (Test-Path -LiteralPath $bak) {
            Remove-Item -LiteralPath $bak -Force -ErrorAction SilentlyContinue
        }
    } else {
        Move-Item -LiteralPath $tmp -Destination $Path -Force
    }
}

function Get-UpdateDockDefaultConfig {
    [CmdletBinding()]
    param()
    $here = $PSScriptRoot
    $bundled = Join-Path $here 'config.json'
    if (Test-Path -LiteralPath $bundled) {
        return Read-UpdateDockJson -Path $bundled
    }
    return [pscustomobject]@{
        schemaVersion = 1
        branding = [pscustomobject]@{
            appName = 'UpdateDock'; orgName = 'IT'; orgBadge = 'Managed'; accentColor = '#0F6CBD'
        }
        schedule = [pscustomobject]@{
            intervalHours = 4; runAtStartup = $true
            quietHours = [pscustomobject]@{ enabled = $false; start = '22:00'; end = '06:00' }
        }
        policy = [pscustomobject]@{
            mode = 'blocklist'; allowlist = @(); blocklist = @('Microsoft.WindowsStore')
            autoUpdate = $true; deferralMinutes = 60; maxDeferralCount = 3; hiddenDeferral = $true; killRunningApps = $false
        }
        ui = [pscustomobject]@{ language = 'nb'; theme = 'system' }
        managedBy = 'Microsoft Intune'
    }
}

function Get-UpdateDockConfig {
    [CmdletBinding()]
    param([string]$Root)
    $p = Get-UpdateDockPaths -Root $Root
    $cfg = $null
    if (Test-Path -LiteralPath $p.Config) {
        $cfg = Read-UpdateDockJson -Path $p.Config
    }
    if (-not $cfg) { $cfg = Get-UpdateDockDefaultConfig }
    # Harden: never allow process kill regardless of config tampering.
    if ($cfg.policy) {
        $cfg.policy | Add-Member -NotePropertyName killRunningApps -NotePropertyValue $false -Force
        $hiddenProp = $cfg.policy.PSObject.Properties['hiddenDeferral']
        if (-not $hiddenProp -or $null -eq $hiddenProp.Value) {
            $cfg.policy | Add-Member -NotePropertyName hiddenDeferral -NotePropertyValue $true -Force
        }
    }
    return $cfg
}

function Test-UpdateDockPackageAllowed {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$PackageId,
        [Parameter(Mandatory)]$Policy
    )
    $id = $PackageId.Trim()
    $mode = [string]$Policy.mode
    if ($mode -eq 'allowlist') {
        $list = @($Policy.allowlist)
        $hits = @($list | Where-Object { $_ -and ($id -eq $_ -or $id -like $_) })
        return $hits.Count -gt 0
    }
    $block = @($Policy.blocklist)
    foreach ($b in $block) {
        if (-not $b) { continue }
        if ($id -eq $b -or $id -like $b) { return $false }
    }
    return $true
}

function Get-UpdateDockProcessNames {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$PackageId,
        [string]$PackageName
    )
    if ($script:ProcessMap.ContainsKey($PackageId)) {
        return @($script:ProcessMap[$PackageId])
    }
    if ($PackageName) {
        $guess = ($PackageName -replace '[^A-Za-z0-9]', '')
        if ($guess) { return @($guess) }
    }
    return @()
}

function Test-UpdateDockAppRunning {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$PackageId,
        [string]$PackageName
    )
    $names = Get-UpdateDockProcessNames -PackageId $PackageId -PackageName $PackageName
    foreach ($n in $names) {
        $procs = @(Get-Process -Name $n -ErrorAction SilentlyContinue)
        if ($procs.Count -gt 0) { return $true }
    }
    return $false
}

function Get-UpdateDockVisibleWaiting {
    [CmdletBinding()]
    param([array]$Waiting)
    return @($Waiting | Where-Object { -not $_.hidden })
}

function Get-UpdateDockOverallStatus {
    [CmdletBinding()]
    param(
        [array]$Queue,
        [array]$Waiting,
        [array]$History,
        [string]$Phase
    )
    if ($Phase -eq 'checking') { return 'checking' }
    $q = @($Queue)
    $w = @($Waiting)
    if ($q | Where-Object { $_.status -in @('downloading', 'installing', 'queued', 'completed') }) {
        return 'updating'
    }
    if ($w.Count -gt 0) { return 'waiting' }
    $recentFail = @($History) | Where-Object { $_.result -eq 'failed' } | Select-Object -First 1
    if ($recentFail -and ($q | Where-Object { $_.status -eq 'failed' })) { return 'error' }
    if ($q | Where-Object { $_.status -eq 'failed' }) { return 'error' }
    return 'up_to_date'
}

function New-UpdateDockState {
    [CmdletBinding()]
    param(
        [string]$OverallStatus = 'up_to_date',
        [string]$WingetPath,
        $PolicySnapshot,
        [array]$Queue = @(),
        [array]$Waiting = @(),
        [array]$History = @(),
        [string]$LastCheckAt,
        [string]$LastSuccessAt
    )
    $now = [datetime]::UtcNow.ToString('o')
    $q = @($Queue)
    $w = @($Waiting)
    $h = @($History)
    [pscustomobject]@{
        schemaVersion  = 1
        generatedAt    = $now
        machine        = $env:COMPUTERNAME
        overallStatus  = $OverallStatus
        lastCheckAt    = $(if ($LastCheckAt) { $LastCheckAt } else { $now })
        lastSuccessAt  = $LastSuccessAt
        wingetPath     = $WingetPath
        policySnapshot = $PolicySnapshot
        queue          = $q
        waiting        = $w
        history        = $h
        summary        = [pscustomobject]@{
            pending  = @($q | Where-Object { $_.status -eq 'queued' }).Count
            updating = @($q | Where-Object { $_.status -in @('downloading', 'installing') }).Count
            waiting  = $w.Count
            updated  = @($h | Where-Object { $_.result -eq 'updated' }).Count
            failed   = @($h | Where-Object { $_.result -eq 'failed' }).Count
        }
    }
}

function Write-UpdateDockLog {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$LogsDir,
        [Parameter(Mandatory)][string]$PackageId,
        [Parameter(Mandatory)][string]$Content
    )
    $safe = ($PackageId -replace '[^A-Za-z0-9._-]', '_')
    $path = Join-Path $LogsDir "$safe.log"
    $utf8 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($path, $Content, $utf8)
    return "$safe.log"
}

function ConvertFrom-UpdateDockWingetTable {
    <#
    .SYNOPSIS
        Parse `winget upgrade` tabular output into objects.
    #>
    [CmdletBinding()]
    param([string]$Text)
    $results = @()
    if ([string]::IsNullOrWhiteSpace($Text)) { return $results }
    $lines = $Text -split "`r?`n"
    $headerIdx = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^\s*Name\s+Id\s+Version\s+Available') {
            $headerIdx = $i
            break
        }
        # Localized headers still contain Id / Version tokens in many locales; fall back to dash separator.
        if ($lines[$i] -match '-{5,}' -and $i -gt 0) {
            $headerIdx = $i - 1
            break
        }
    }
    if ($headerIdx -lt 0) { return $results }
    $header = $lines[$headerIdx]
    $idStart = $header.IndexOf('Id')
    $verStart = $header.IndexOf('Version')
    $availStart = $header.IndexOf('Available')
    $srcStart = $header.IndexOf('Source')
    if ($idStart -lt 0 -or $verStart -lt 0 -or $availStart -lt 0) { return $results }

    for ($i = $headerIdx + 2; $i -lt $lines.Count; $i++) {
        $line = $lines[$i]
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        if ($line -match 'upgrades? available' -or $line -match 'oppgraderinger') { continue }
        if ($line.Length -lt $availStart) { continue }
        $name = $line.Substring(0, [Math]::Min($idStart, $line.Length)).Trim()
        $id = ''
        $ver = ''
        $avail = ''
        if ($line.Length -gt $idStart) {
            $idLen = [Math]::Max(0, [Math]::Min($verStart, $line.Length) - $idStart)
            $id = $line.Substring($idStart, $idLen).Trim()
        }
        if ($line.Length -gt $verStart) {
            $verLen = [Math]::Max(0, [Math]::Min($availStart, $line.Length) - $verStart)
            $ver = $line.Substring($verStart, $verLen).Trim()
        }
        if ($line.Length -gt $availStart) {
            $end = if ($srcStart -gt $availStart -and $line.Length -gt $srcStart) { $srcStart } else { $line.Length }
            $avail = $line.Substring($availStart, [Math]::Max(0, $end - $availStart)).Trim()
        }
        if ($id -and $avail) {
            $results += [pscustomobject]@{
                Name             = $name
                Id               = $id
                Version          = $ver
                AvailableVersion = $avail
            }
        }
    }
    return $results
}

function Get-UpdateDockAvailableUpgrades {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$WingetPath
    )
    $jsonArgs = @('upgrade', '--output', 'json', '--accept-source-agreements', '--disable-interactivity')
    $jsonOut = & $WingetPath @jsonArgs 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0 -and $jsonOut -match '^\s*[\{\[]') {
        try {
            $parsed = $jsonOut | ConvertFrom-Json
            $items = @()
            $source = $parsed
            if ($parsed.PSObject.Properties.Name -contains 'Sources') { $source = $parsed }
            # winget JSON shapes vary; collect objects that look like packages
            $candidates = @()
            if ($parsed -is [System.Array]) { $candidates = $parsed }
            elseif ($parsed.Packages) { $candidates = @($parsed.Packages) }
            elseif ($parsed.Upgrades) { $candidates = @($parsed.Upgrades) }
            foreach ($c in $candidates) {
                $id = $c.PackageIdentifier; if (-not $id) { $id = $c.Id }
                $name = $c.PackageName; if (-not $name) { $name = $c.Name }
                $ver = $c.InstalledVersion; if (-not $ver) { $ver = $c.Version }
                $avail = $c.AvailableVersion; if (-not $avail) { $avail = $c.Available }
                if ($id -and $avail) {
                    $items += [pscustomobject]@{
                        Name = $name; Id = $id; Version = $ver; AvailableVersion = $avail
                    }
                }
            }
            if ($items.Count -gt 0) { return $items }
        } catch {
            # fall through to table parse
        }
    }

    $tableArgs = @('upgrade', '--accept-source-agreements', '--disable-interactivity')
    $tableOut = & $WingetPath @tableArgs 2>&1 | Out-String
    return @(ConvertFrom-UpdateDockWingetTable -Text $tableOut)
}

function Invoke-UpdateDockWingetUpgrade {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$WingetPath,
        [Parameter(Mandatory)][string]$PackageId
    )
    $args = @(
        'upgrade',
        '--id', $PackageId,
        '--exact',
        '--silent',
        '--disable-interactivity',
        '--accept-package-agreements',
        '--accept-source-agreements'
    )
    $output = & $WingetPath @args 2>&1 | Out-String
    [pscustomobject]@{
        ExitCode = $LASTEXITCODE
        Output   = $output
    }
}

function Read-UpdateDockSignals {
    [CmdletBinding()]
    param([string]$Root)
    $p = Get-UpdateDockPaths -Root $Root
    if (-not (Test-Path -LiteralPath $p.Signal)) { return @() }
    try {
        $doc = Read-UpdateDockJson -Path $p.Signal
        if ($doc -and $doc.actions) { return @($doc.actions) }
    } catch {
        return @()
    }
    return @()
}

function Clear-UpdateDockSignals {
    [CmdletBinding()]
    param([string]$Root)
    $p = Get-UpdateDockPaths -Root $Root
    if (Test-Path -LiteralPath $p.Signal) {
        Remove-Item -LiteralPath $p.Signal -Force -ErrorAction SilentlyContinue
    }
}

function Merge-UpdateDockWaitingDeferrals {
    [CmdletBinding()]
    param(
        [array]$Waiting,
        [array]$PreviousWaiting
    )
    $prev = @{}
    foreach ($w in @($PreviousWaiting)) {
        if ($w.packageId) { $prev[$w.packageId] = $w }
    }
    $out = @()
    foreach ($w in @($Waiting)) {
        if ($prev.ContainsKey($w.packageId)) {
            $old = $prev[$w.packageId]
            if (-not $w.deferUntil -and $old.deferUntil) { $w.deferUntil = $old.deferUntil }
            if ($null -eq $w.deferCount -and $null -ne $old.deferCount) { $w.deferCount = $old.deferCount }
            if ($null -eq $w.updateWhenClosed -and $null -ne $old.updateWhenClosed) { $w.updateWhenClosed = $old.updateWhenClosed }
            if ($null -eq $w.hidden -and $null -ne $old.hidden) { $w.hidden = $old.hidden }
        }
        $out += $w
    }
    return $out
}

Export-ModuleMember -Function @(
    'Get-UpdateDockPaths',
    'Initialize-UpdateDockDirectories',
    'Find-UpdateDockWinget',
    'Read-UpdateDockJson',
    'Write-UpdateDockAtomicJson',
    'Get-UpdateDockDefaultConfig',
    'Get-UpdateDockConfig',
    'Test-UpdateDockPackageAllowed',
    'Get-UpdateDockProcessNames',
    'Test-UpdateDockAppRunning',
    'Get-UpdateDockVisibleWaiting',
    'Get-UpdateDockOverallStatus',
    'New-UpdateDockState',
    'Write-UpdateDockLog',
    'ConvertFrom-UpdateDockWingetTable',
    'Get-UpdateDockAvailableUpgrades',
    'Invoke-UpdateDockWingetUpgrade',
    'Read-UpdateDockSignals',
    'Clear-UpdateDockSignals',
    'Merge-UpdateDockWaitingDeferrals'
)
