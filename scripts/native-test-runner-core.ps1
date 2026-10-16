Set-StrictMode -Version Latest

function Get-NativeTestProfile {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Name)

    $coreStep = [pscustomobject]@{
        Name = 'core'
        Executable = 'pnpm'
        Arguments = @('verify:combat-slice')
    }
    $westernStep = [pscustomobject]@{
        Name = 'western'
        Executable = 'pnpm'
        Arguments = @('verify:western')
    }
    $profiles = @{
        core = @($coreStep)
        western = @($westernStep)
        all = @($coreStep, $westernStep)
        sunken = @(
            [pscustomobject]@{ Name = 'sunken'; Executable = 'pnpm'; Arguments = @('verify:sunken-gates') },
            [pscustomobject]@{ Name = 'lint'; Executable = 'pnpm'; Arguments = @('lint') }
        )
        pending = @(
            [pscustomobject]@{ Name = 'visual-assets'; Executable = 'pnpm'; Arguments = @('verify:visual-assets') },
            [pscustomobject]@{ Name = 'sunken'; Executable = 'pnpm'; Arguments = @('verify:sunken-gates') },
            [pscustomobject]@{ Name = 'presentation-content'; Executable = 'pnpm'; Arguments = @('verify:presentation-content') },
            [pscustomobject]@{ Name = 'lint'; Executable = 'pnpm'; Arguments = @('lint') }
        )
    }

    $normalizedName = $Name.Trim().ToLowerInvariant()
    if (-not $profiles.ContainsKey($normalizedName)) {
        throw "Unknown test profile '$Name'. Supported profiles: all, core, western, sunken, pending."
    }
    return $profiles[$normalizedName]
}

function Test-NativeGateEvidence {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][ValidateSet('core', 'western', 'all', 'sunken', 'pending')][string]$Profile,
        [Parameter(Mandatory)][AllowEmptyString()][string]$LogText
    )

    $evidenceProfile = if ($Profile -eq 'all') { 'core' } else { $Profile }
    $requiredMarkers = switch ($evidenceProfile) {
        'core' {
            @(
                'PASS SCENARIO_22_STANDARD_HOME_REDEPLOY_FORCES_A_BORDER_COMMITMENT_CHOICE',
                'DIAGNOSTIC OPENING_BRANCH externalDivergence=',
                'DIAGNOSTIC CAMPAIGN_DEPTH three_banners_border_war',
                'playerLosses=',
                'rivalsEngaged=',
                'PASS SCENARIO_23_BUDGET_ONE_EXPERIMENT_DIFFERS_ONLY_BY_FACTION_COMMAND_BUDGET',
                'PASS SCENARIO_24_BUDGET_ONE_FORCES_ONE_FACTION_LEVEL_COMMAND_CHOICE',
                'Scenario validation: 24/24 PASS',
                'DIAGNOSTIC BUDGET_ONE_PACING three_banners_budget_one_experiment/kingdom',
                'DIAGNOSTIC BUDGET_ONE_PACING three_banners_budget_one_experiment/empire',
                'DIAGNOSTIC BUDGET_ONE_PACING three_banners_budget_one_experiment/league',
                'PASS STG_15 candidate AI runs multi-round legally and deterministically with real front movement',
                'Sunken Three Gates headless validation: 15/15 PASS',
                'Presentation content validation: 7/7 PASS'
            )
        }
        'sunken' {
            @(
                'PASS STG_09 first winning attack on a two-CP gate half creates a front instead of instant capture',
                'PASS STG_10 two-gate victory needs a second player phase after both first breakthroughs',
                'PASS STG_12 AI context targets only required gate halves that are not securely controlled',
                'PASS STG_13 candidate remains headless and does not register in graphical HUMAN_SCENARIOS',
                'PASS STG_14 existing standard scenario remains one-CP frontier and unchanged by candidate creation',
                'PASS STG_15 candidate AI runs multi-round legally and deterministically with real front movement',
                'Sunken Three Gates headless validation: 15/15 PASS'
            )
        }
        'pending' {
            @(
                'VISUAL ASSETS PASS:',
                'PASS STG_10 two-gate victory needs a second player phase after both first breakthroughs',
                'PASS STG_15 candidate AI runs multi-round legally and deterministically with real front movement',
                'Sunken Three Gates headless validation: 15/15 PASS',
                'Presentation content validation: 7/7 PASS'
            )
        }
        default { @() }
    }

    $found = [System.Collections.Generic.List[string]]::new()
    $missing = [System.Collections.Generic.List[string]]::new()
    foreach ($marker in $requiredMarkers) {
        if ($LogText.IndexOf($marker, [System.StringComparison]::Ordinal) -ge 0) {
            $found.Add($marker)
        } else {
            $missing.Add($marker)
        }
    }

    $graphicsBehavior = $null
    $visualAssets = $null
    if ($evidenceProfile -eq 'core') {
        $matches = [regex]::Matches($LogText, '(?m)^\s*(\d+)\s*/\s*(\d+) graphics behavior regressions passed\s*$')
        $validMatches = @($matches | Where-Object {
            [int]$_.Groups[1].Value -gt 0 -and [int]$_.Groups[1].Value -eq [int]$_.Groups[2].Value
        })
        if ($validMatches.Count -gt 0) {
            $selected = $validMatches[-1]
            $graphicsBehavior = [pscustomobject]@{
                Passed = [int]$selected.Groups[1].Value
                Total = [int]$selected.Groups[2].Value
            }
            $found.Add("Graphics Behavior $($graphicsBehavior.Passed)/$($graphicsBehavior.Total)")
        } else {
            $missing.Add('graphics behavior count is not a complete positive N/N result')
        }
    }
    if ($evidenceProfile -eq 'pending') {
        $visualMatches = [regex]::Matches($LogText, '(?m)^VISUAL ASSETS PASS:\s*(\d+)\s+files\b')
        $validVisualMatches = @($visualMatches | Where-Object { [int]$_.Groups[1].Value -gt 0 })
        if ($validVisualMatches.Count -gt 0) {
            $selectedVisualMatch = $validVisualMatches[-1]
            $visualAssets = [pscustomobject]@{ Files = [int]$selectedVisualMatch.Groups[1].Value }
            $found.Add("Visual Assets $($visualAssets.Files) files")
        } else {
            $missing.Add('visual assets pass summary does not include a positive file count')
        }
    }

    return [pscustomobject]@{
        Profile = $Profile
        Passed = ($missing.Count -eq 0)
        Found = @($found.ToArray())
        Missing = @($missing.ToArray())
        GraphicsBehavior = $graphicsBehavior
        VisualAssets = $visualAssets
    }
}

function New-NativeRunDirectory {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$BasePath,
        [Parameter(Mandatory)][ValidateSet('all', 'core', 'western', 'sunken', 'pending')][string]$Profile,
        [Parameter(Mandatory)][datetimeoffset]$StartedAt
    )

    [System.IO.Directory]::CreateDirectory($BasePath) | Out-Null
    $timestamp = $StartedAt.ToLocalTime().ToString('yyyyMMdd-HHmmss-fff')
    do {
        $runId = "$timestamp-$Profile-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
        $path = Join-Path $BasePath $runId
    } while (Test-Path -LiteralPath $path)

    [System.IO.Directory]::CreateDirectory($path) | Out-Null
    return [pscustomobject]@{ RunId = $runId; Path = $path }
}

function New-NativeRunSummary {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Profile,
        [Parameter(Mandatory)][string]$RunId,
        [Parameter(Mandatory)][datetimeoffset]$StartedAt,
        [Parameter(Mandatory)][datetimeoffset]$CompletedAt,
        [Parameter(Mandatory)][AllowEmptyCollection()][object[]]$StepResults,
        [Parameter(Mandatory)]$Evidence,
        [Parameter(Mandatory)][int]$ExitCode
    )

    return [pscustomobject]@{
        RunId = $RunId
        Profile = $Profile
        StartedAt = $StartedAt.ToString('o')
        CompletedAt = $CompletedAt.ToString('o')
        ElapsedSeconds = [math]::Round(($CompletedAt - $StartedAt).TotalSeconds, 2)
        Steps = @($StepResults)
        Evidence = $Evidence
        ExitCode = $ExitCode
        Outcome = if ($ExitCode -eq 0 -and $Evidence.Passed) { 'PASS' } else { 'FAIL' }
    }
}

function Invoke-NativeTestCommand {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Executable,
        [Parameter(Mandatory)][AllowEmptyCollection()][string[]]$Arguments,
        [Parameter(Mandatory)][string]$WorkingDirectory,
        [Parameter(Mandatory)][string]$StdoutPath,
        [Parameter(Mandatory)][string]$StderrPath
    )

    foreach ($path in @($StdoutPath, $StderrPath)) {
        $parent = Split-Path -Parent $path
        if ($parent) { [System.IO.Directory]::CreateDirectory($parent) | Out-Null }
        if (Test-Path -LiteralPath $path) {
            throw "Refusing to overwrite existing Native test log '$path'."
        }
    }

    $startedAt = [datetimeoffset]::Now
    $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
    $process = Start-Process -FilePath $Executable -ArgumentList $Arguments -WorkingDirectory $WorkingDirectory -RedirectStandardOutput $StdoutPath -RedirectStandardError $StderrPath -NoNewWindow -PassThru -Wait -ErrorAction Stop
    $stopwatch.Stop()
    $stdout = if (Test-Path -LiteralPath $StdoutPath) { Get-Content -LiteralPath $StdoutPath -Raw } else { '' }
    $stderr = if (Test-Path -LiteralPath $StderrPath) { Get-Content -LiteralPath $StderrPath -Raw } else { '' }

    return [pscustomobject]@{
        ExitCode = [int]$process.ExitCode
        StartedAt = $startedAt
        CompletedAt = [datetimeoffset]::Now
        ElapsedSeconds = [math]::Round($stopwatch.Elapsed.TotalSeconds, 2)
        Stdout = $stdout
        Stderr = $stderr
        StdoutPath = $StdoutPath
        StderrPath = $StderrPath
    }
}

function Invoke-NativeTestSteps {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Steps,
        [Parameter(Mandatory)][string]$WorkingDirectory,
        [Parameter(Mandatory)][string]$RunDirectory
    )

    [System.IO.Directory]::CreateDirectory($RunDirectory) | Out-Null
    $combinedPath = Join-Path $RunDirectory 'combined.log'
    if (Test-Path -LiteralPath $combinedPath) {
        throw "Refusing to overwrite existing combined log '$combinedPath'."
    }
    [System.IO.File]::WriteAllText($combinedPath, '')

    $results = [System.Collections.Generic.List[object]]::new()
    $exitCode = 0
    foreach ($step in $Steps) {
        $safeName = $step.Name -replace '[^A-Za-z0-9._-]', '-'
        $stdoutPath = Join-Path $RunDirectory ($safeName + '.stdout.log')
        $stderrPath = Join-Path $RunDirectory ($safeName + '.stderr.log')
        $commandLine = ($step.Executable + ' ' + ($step.Arguments -join ' ')).Trim()
        Write-Host "[RUN] $commandLine"

        $processResult = Invoke-NativeTestCommand -Executable $step.Executable -Arguments @($step.Arguments) -WorkingDirectory $WorkingDirectory -StdoutPath $stdoutPath -StderrPath $stderrPath
        $result = [pscustomobject]@{
            Name = $step.Name
            Command = $commandLine
            ExitCode = $processResult.ExitCode
            StartedAt = $processResult.StartedAt.ToString('o')
            CompletedAt = $processResult.CompletedAt.ToString('o')
            ElapsedSeconds = $processResult.ElapsedSeconds
            StdoutLogPath = $stdoutPath
            StderrLogPath = $stderrPath
            LogPath = $combinedPath
        }
        $results.Add($result)

        $combinedText = "### $commandLine (exit $($processResult.ExitCode))`r`n"
        if ($processResult.Stdout) { $combinedText += "[stdout]`r`n$($processResult.Stdout)`r`n" }
        if ($processResult.Stderr) { $combinedText += "[stderr]`r`n$($processResult.Stderr)`r`n" }
        [System.IO.File]::AppendAllText($combinedPath, $combinedText)

        Write-Host "[EXIT] $($step.Name): $($processResult.ExitCode) in $($processResult.ElapsedSeconds)s"
        if ($processResult.ExitCode -ne 0) {
            $exitCode = $processResult.ExitCode
            break
        }
    }

    return [pscustomobject]@{
        StepResults = @($results.ToArray())
        ExitCode = $exitCode
        CombinedLogPath = $combinedPath
    }
}
