$ErrorActionPreference = 'Stop'

$corePath = Join-Path $PSScriptRoot 'native-test-runner-core.ps1'
. $corePath

$checks = 0

function Assert-Equal($Actual, $Expected, [string]$Name) {
    $actualJson = ConvertTo-Json -InputObject $Actual -Depth 12 -Compress -WarningAction SilentlyContinue
    $expectedJson = ConvertTo-Json -InputObject $Expected -Depth 12 -Compress -WarningAction SilentlyContinue
    if ($actualJson -cne $expectedJson) { throw "FAIL $Name`nExpected: $expectedJson`nActual:   $actualJson" }
    $script:checks++
    Write-Output "PASS $Name"
}

function Assert-True([bool]$Condition, [string]$Name) {
    if (-not $Condition) { throw "FAIL $Name" }
    $script:checks++
    Write-Output "PASS $Name"
}

$expectedProfiles = @{
    core = @('pnpm verify:combat-slice')
    western = @('pnpm verify:western')
    all = @('pnpm verify:combat-slice', 'pnpm verify:western')
    sunken = @('pnpm verify:sunken-gates', 'pnpm lint')
    pending = @('pnpm verify:visual-assets', 'pnpm verify:sunken-gates', 'pnpm verify:presentation-content', 'pnpm lint')
}

foreach ($profileName in @('core', 'western', 'all', 'sunken', 'pending')) {
    $profile = @(Get-NativeTestProfile -Name $profileName)
    $commands = @($profile | ForEach-Object { $_.Executable + ' ' + ($_.Arguments -join ' ') })
    Assert-Equal -Actual $commands -Expected $expectedProfiles[$profileName] -Name "PROFILE_$($profileName.ToUpperInvariant())_ORDER"
}

$unknownRejected = $false
try { Get-NativeTestProfile -Name 'not-a-profile' | Out-Null } catch { $unknownRejected = $true }
Assert-True -Condition $unknownRejected -Name 'PROFILE_UNKNOWN_REJECTED'

$coreFixture = @'
PASS SCENARIO_22_STANDARD_HOME_REDEPLOY_FORCES_A_BORDER_COMMITMENT_CHOICE
DIAGNOSTIC OPENING_BRANCH externalDivergence=false
DIAGNOSTIC CAMPAIGN_DEPTH three_banners_border_war playerLosses=2 rivalsEngaged=2
PASS SCENARIO_23_BUDGET_ONE_EXPERIMENT_DIFFERS_ONLY_BY_FACTION_COMMAND_BUDGET
PASS SCENARIO_24_BUDGET_ONE_FORCES_ONE_FACTION_LEVEL_COMMAND_CHOICE
Scenario validation: 24/24 PASS
18/18 graphics behavior regressions passed
DIAGNOSTIC BUDGET_ONE_PACING three_banners_budget_one_experiment/kingdom noWinnerWithin80=true
DIAGNOSTIC BUDGET_ONE_PACING three_banners_budget_one_experiment/empire noWinnerWithin80=true
DIAGNOSTIC BUDGET_ONE_PACING three_banners_budget_one_experiment/league noWinnerWithin80=true
PASS STG_15 candidate AI runs multi-round legally and deterministically with real front movement
Sunken Three Gates headless validation: 15/15 PASS
Presentation content validation: 7/7 PASS
'@
$coreEvidence = Test-NativeGateEvidence -Profile 'core' -LogText $coreFixture
Assert-True -Condition $coreEvidence.Passed -Name 'EVIDENCE_CORE_CURRENT_18_OF_18'
Assert-Equal -Actual $coreEvidence.GraphicsBehavior -Expected ([pscustomobject]@{ Passed = 18; Total = 18 }) -Name 'EVIDENCE_GRAPHICS_COUNT_RECORDED'
$allEvidence = Test-NativeGateEvidence -Profile 'all' -LogText $coreFixture
Assert-True -Condition $allEvidence.Passed -Name 'EVIDENCE_ALL_RETAINS_CORE_GATE'

$alternateGraphicsFixture = $coreFixture.Replace('18/18 graphics behavior regressions passed', '23/23 graphics behavior regressions passed')
$alternateEvidence = Test-NativeGateEvidence -Profile 'core' -LogText $alternateGraphicsFixture
Assert-True -Condition $alternateEvidence.Passed -Name 'EVIDENCE_GRAPHICS_COUNT_IS_NOT_HARDCODED'
Assert-Equal -Actual $alternateEvidence.GraphicsBehavior -Expected ([pscustomobject]@{ Passed = 23; Total = 23 }) -Name 'EVIDENCE_ALTERNATE_GRAPHICS_COUNT_RECORDED'

$mismatchFixture = $coreFixture.Replace('18/18 graphics behavior regressions passed', '18/19 graphics behavior regressions passed')
$mismatchEvidence = Test-NativeGateEvidence -Profile 'core' -LogText $mismatchFixture
Assert-True -Condition (-not $mismatchEvidence.Passed -and $mismatchEvidence.Missing -contains 'graphics behavior count is not a complete positive N/N result') -Name 'EVIDENCE_GRAPHICS_COUNT_MISMATCH_REJECTED'

$missingMarkerEvidence = Test-NativeGateEvidence -Profile 'core' -LogText ($coreFixture.Replace('PASS SCENARIO_23_BUDGET_ONE_EXPERIMENT_DIFFERS_ONLY_BY_FACTION_COMMAND_BUDGET', ''))
Assert-True -Condition (-not $missingMarkerEvidence.Passed -and $missingMarkerEvidence.Missing -contains 'PASS SCENARIO_23_BUDGET_ONE_EXPERIMENT_DIFFERS_ONLY_BY_FACTION_COMMAND_BUDGET') -Name 'EVIDENCE_REQUIRED_MARKER_MISSING'

$sunkenFixture = @'
PASS STG_09 first winning attack on a two-CP gate half creates a front instead of instant capture
PASS STG_10 two-gate victory needs a second player phase after both first breakthroughs
PASS STG_12 AI context targets only required gate halves that are not securely controlled
PASS STG_13 candidate remains headless and does not register in graphical HUMAN_SCENARIOS
PASS STG_14 existing standard scenario remains one-CP frontier and unchanged by candidate creation
PASS STG_15 candidate AI runs multi-round legally and deterministically with real front movement
Sunken Three Gates headless validation: 15/15 PASS
'@
Assert-True -Condition (Test-NativeGateEvidence -Profile 'sunken' -LogText $sunkenFixture).Passed -Name 'EVIDENCE_SUNKEN_PROFILE'

$pendingFixture = @'
VISUAL ASSETS PASS: 40 files (31 classic + 9 western), 6 commanders, 3 factions, 13 UI icons, 5 control-point icons, 4 runtime PNGs, 9 territory mappings
PASS STG_10 two-gate victory needs a second player phase after both first breakthroughs
PASS STG_15 candidate AI runs multi-round legally and deterministically with real front movement
Sunken Three Gates headless validation: 15/15 PASS
Presentation content validation: 7/7 PASS
'@
$pendingEvidence = Test-NativeGateEvidence -Profile 'pending' -LogText $pendingFixture
Assert-True -Condition $pendingEvidence.Passed -Name 'EVIDENCE_PENDING_PROFILE_CURRENT_40'
Assert-Equal -Actual $pendingEvidence.VisualAssets.Files -Expected 40 -Name 'EVIDENCE_PENDING_FILE_COUNT_RECORDED'
$futurePendingFixture = $pendingFixture.Replace('40 files', '41 files')
$futurePendingEvidence = Test-NativeGateEvidence -Profile 'pending' -LogText $futurePendingFixture
Assert-True -Condition $futurePendingEvidence.Passed -Name 'EVIDENCE_PENDING_FILE_COUNT_NOT_HARDCODED'
Assert-Equal -Actual $futurePendingEvidence.VisualAssets.Files -Expected 41 -Name 'EVIDENCE_PENDING_ALTERNATE_FILE_COUNT_RECORDED'

$summary = New-NativeRunSummary -Profile 'core' -RunId 'fixture-run' -StartedAt ([datetimeoffset]'2026-10-10T12:00:00+09:00') -CompletedAt ([datetimeoffset]'2026-10-10T12:00:02+09:00') -StepResults @([pscustomobject]@{ Name = 'Core'; Command = 'pnpm verify:combat-slice'; ExitCode = 17; ElapsedSeconds = 2; LogPath = 'core.log' }) -Evidence $coreEvidence -ExitCode 17
Assert-Equal -Actual $summary.ExitCode -Expected 17 -Name 'SUMMARY_NONZERO_EXIT_PRESERVED'
Assert-Equal -Actual $summary.Steps[0].ExitCode -Expected 17 -Name 'SUMMARY_STEP_EXIT_PRESERVED'
Assert-Equal -Actual $summary.Outcome -Expected 'FAIL' -Name 'SUMMARY_OUTCOME_FAIL'

$fixtureDirectory = Join-Path $env:TEMP ('native-test-runner-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixtureDirectory | Out-Null
try {
    $stdoutPath = Join-Path $fixtureDirectory 'stdout.log'
    $stderrPath = Join-Path $fixtureDirectory 'stderr.log'
    $powershellPath = Join-Path $PSHOME 'powershell.exe'
    $processResult = Invoke-NativeTestCommand -Executable $powershellPath -Arguments @('-NoProfile', '-Command', "Write-Output 'native-runner-fixture'; exit 17") -WorkingDirectory $PSScriptRoot -StdoutPath $stdoutPath -StderrPath $stderrPath
    Assert-Equal -Actual $processResult.ExitCode -Expected 17 -Name 'PROCESS_EXIT_CODE_PRESERVED'
    Assert-True -Condition ($processResult.Stdout -match 'native-runner-fixture') -Name 'PROCESS_STDOUT_CAPTURED'
    Assert-True -Condition (Test-Path $stdoutPath -PathType Leaf) -Name 'PROCESS_STDOUT_LOG_CREATED'
    Assert-True -Condition (Test-Path $stderrPath -PathType Leaf) -Name 'PROCESS_STDERR_LOG_CREATED'
} finally {
    Remove-Item -LiteralPath @($stdoutPath, $stderrPath) -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $fixtureDirectory -Force -ErrorAction SilentlyContinue
}

$pnpmFixtureDirectory = Join-Path $env:TEMP ('native-test-runner-pnpm-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $pnpmFixtureDirectory | Out-Null
try {
    $pnpmApplication = Get-Command 'pnpm.cmd' -CommandType Application | Select-Object -First 1
    $pnpmResult = Invoke-NativeTestCommand -Executable $pnpmApplication.Source -Arguments @('--version') -WorkingDirectory $PSScriptRoot -StdoutPath (Join-Path $pnpmFixtureDirectory 'stdout.log') -StderrPath (Join-Path $pnpmFixtureDirectory 'stderr.log')
    Assert-Equal -Actual $pnpmResult.ExitCode -Expected 0 -Name 'PROCESS_PNPM_CMD_LAUNCHES'
    Assert-True -Condition ($pnpmResult.Stdout -match '^[0-9]+\.[0-9]+\.[0-9]+') -Name 'PROCESS_PNPM_VERSION_CAPTURED'
} finally {
    Remove-Item -LiteralPath @((Join-Path $pnpmFixtureDirectory 'stdout.log'), (Join-Path $pnpmFixtureDirectory 'stderr.log')) -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $pnpmFixtureDirectory -Force -ErrorAction SilentlyContinue
}

$stepFixtureDirectory = Join-Path $env:TEMP ('native-test-runner-steps-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stepFixtureDirectory | Out-Null
try {
    $powershellPath = Join-Path $PSHOME 'powershell.exe'
    $stepFixture = @(
        [pscustomobject]@{ Name = 'first'; Executable = $powershellPath; Arguments = @('-NoProfile', '-Command', "Write-Output first-stage; exit 17") },
        [pscustomobject]@{ Name = 'second'; Executable = $powershellPath; Arguments = @('-NoProfile', '-Command', "Write-Output second-stage") }
    )
    $stepRun = Invoke-NativeTestSteps -Steps $stepFixture -WorkingDirectory $PSScriptRoot -RunDirectory $stepFixtureDirectory
    Assert-Equal -Actual $stepRun.ExitCode -Expected 17 -Name 'STEPS_FIRST_FAILURE_EXIT_PRESERVED'
    Assert-Equal -Actual @($stepRun.StepResults).Count -Expected 1 -Name 'STEPS_FAIL_FAST'
    Assert-True -Condition (Test-Path (Join-Path $stepFixtureDirectory 'combined.log') -PathType Leaf) -Name 'STEPS_COMBINED_LOG_CREATED'
    Assert-True -Condition (-not (Test-Path (Join-Path $stepFixtureDirectory 'second.stdout.log'))) -Name 'STEPS_LATER_LOG_NOT_CREATED'
} finally {
    Remove-Item -LiteralPath @((Join-Path $stepFixtureDirectory 'first.stdout.log'), (Join-Path $stepFixtureDirectory 'first.stderr.log'), (Join-Path $stepFixtureDirectory 'second.stdout.log'), (Join-Path $stepFixtureDirectory 'second.stderr.log'), (Join-Path $stepFixtureDirectory 'combined.log')) -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $stepFixtureDirectory -Force -ErrorAction SilentlyContinue
}

$runDirectoryRoot = Join-Path $env:TEMP ('native-test-runner-runs-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $runDirectoryRoot | Out-Null
$firstRun = $null
$secondRun = $null
try {
    $sameStart = [datetimeoffset]::Now
    $firstRun = New-NativeRunDirectory -BasePath $runDirectoryRoot -Profile 'core' -StartedAt $sameStart
    $secondRun = New-NativeRunDirectory -BasePath $runDirectoryRoot -Profile 'core' -StartedAt $sameStart
    Assert-True -Condition ($firstRun.Path -ne $secondRun.Path -and (Test-Path $firstRun.Path -PathType Container) -and (Test-Path $secondRun.Path -PathType Container)) -Name 'RUN_DIRECTORIES_UNIQUE'
    Assert-True -Condition ($firstRun.RunId -match '^\d{8}-\d{6}-\d{3}-core-[0-9a-f]{8}$') -Name 'RUN_ID_TIMESTAMP_PROFILE_AND_SUFFIX'
} finally {
    if ($firstRun) { Remove-Item -LiteralPath $firstRun.Path -Force -ErrorAction SilentlyContinue }
    if ($secondRun) { Remove-Item -LiteralPath $secondRun.Path -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $runDirectoryRoot -Force -ErrorAction SilentlyContinue
}

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runTestsPath = Join-Path $projectRoot 'RUN_TESTS.cmd'
Assert-True -Condition (Test-Path -LiteralPath $runTestsPath -PathType Leaf) -Name 'WRAPPER_RUN_TESTS_EXISTS'
$runTestsText = Get-Content -LiteralPath $runTestsPath -Raw
Assert-True -Condition ($runTestsText -match 'scripts\\run-native-tests\.ps1') -Name 'WRAPPER_RUN_TESTS_USES_SHARED_RUNNER'
Assert-True -Condition ($runTestsText -match 'exit /b %ERRORLEVEL%') -Name 'WRAPPER_RUN_TESTS_PROPAGATES_EXIT'
Assert-True -Condition ($runTestsText -match 'if "%~1"==""' -and $runTestsText -match 'TEST_PROFILE=all') -Name 'WRAPPER_NO_ARGUMENT_PASSES_ALL'
$runnerText = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'run-native-tests.ps1') -Raw
Assert-True -Condition ($runnerText -match '\[string\]\$Profile = ''all''') -Name 'WRAPPER_NO_ARGUMENT_DEFAULTS_ALL'
Assert-True -Condition ($runnerText -match "Contains\('VISUAL ASSETS PASS:'\)" -and $runnerText -notmatch 'VISUAL ASSETS PASS: 31 files') -Name 'PENDING_SUMMARY_ASSET_MARKER_IS_DYNAMIC'
$summaryClearIndex = $runnerText.IndexOf("Remove-Item -LiteralPath (Join-Path `$compatibilityRoot `$summaryName)", [System.StringComparison]::Ordinal)
$firstCommandIndex = $runnerText.IndexOf('Invoke-NativeTestSteps -Steps', [System.StringComparison]::Ordinal)
Assert-True -Condition ($summaryClearIndex -ge 0 -and $firstCommandIndex -gt $summaryClearIndex) -Name 'GATE_SUMMARY_CLEARED_BEFORE_EXECUTION'

$legacyWrapperProfiles = @{
    'VERIFY_COMBAT_SLICE.cmd' = 'core'
    'VERIFY_PENDING_BASELINES.cmd' = 'pending'
    'VERIFY_SUNKEN_GATES.cmd' = 'sunken'
}
foreach ($wrapperName in $legacyWrapperProfiles.Keys) {
    $wrapperText = Get-Content -LiteralPath (Join-Path $projectRoot $wrapperName) -Raw
    $profilePattern = '-Profile\s+"?' + [regex]::Escape($legacyWrapperProfiles[$wrapperName]) + '"?'
    Assert-True -Condition ($wrapperText -match 'scripts\\run-native-tests\.ps1' -and $wrapperText -match $profilePattern) -Name "WRAPPER_$($legacyWrapperProfiles[$wrapperName].ToUpperInvariant())_DELEGATES"
    Assert-True -Condition ($wrapperText -match 'exit /b %ERRORLEVEL%') -Name "WRAPPER_$($legacyWrapperProfiles[$wrapperName].ToUpperInvariant())_PROPAGATES_EXIT"
}

$playGraphicsText = Get-Content -LiteralPath (Join-Path $projectRoot 'PLAY_GRAPHICS.cmd') -Raw
$verifyCallIndex = $playGraphicsText.IndexOf('call VERIFY_COMBAT_SLICE.cmd', [System.StringComparison]::OrdinalIgnoreCase)
$verifyFailureIndex = $playGraphicsText.IndexOf('if errorlevel 1 goto :VERIFY_FAILED', [System.StringComparison]::OrdinalIgnoreCase)
$launcherCallIndex = $playGraphicsText.IndexOf('scripts\play-graphics.ps1', [System.StringComparison]::OrdinalIgnoreCase)
Assert-True -Condition ($verifyCallIndex -ge 0 -and $verifyFailureIndex -gt $verifyCallIndex -and $launcherCallIndex -gt $verifyFailureIndex) -Name 'WRAPPER_GRAPHICS_PREFLIGHT_BEFORE_LAUNCH'
Assert-True -Condition ($playGraphicsText -match 'scripts\\play-graphics\.ps1' -and $playGraphicsText -notmatch 'start "" "http://127\.0\.0\.1:5173"') -Name 'WRAPPER_GRAPHICS_DELEGATES_SAFE_LAUNCH'
$graphicsLauncherPath = Join-Path $PSScriptRoot 'play-graphics.ps1'
$graphicsLauncherText = if (Test-Path -LiteralPath $graphicsLauncherPath) { Get-Content -LiteralPath $graphicsLauncherPath -Raw } else { '' }
$portGuardIndex = $graphicsLauncherText.IndexOf("Test-ListenerPort", [System.StringComparison]::Ordinal)
$gameTitleIndex = $graphicsLauncherText.IndexOf("`$expectedTitle", [System.StringComparison]::Ordinal)
$browserOpenIndex = $graphicsLauncherText.IndexOf("Start-Process", [System.StringComparison]::Ordinal)
Assert-True -Condition ($portGuardIndex -ge 0 -and $gameTitleIndex -ge 0 -and $browserOpenIndex -gt $gameTitleIndex) -Name 'GRAPHICS_LAUNCHER_VALIDATES_PORT_AND_PROJECT_BEFORE_OPEN'

$wrapperFixtureDirectory = Join-Path $env:TEMP ('native-test-runner-wrapper-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $wrapperFixtureDirectory | Out-Null
try {
    $invalidProfileCommand = "& '$runTestsPath' invalid-profile; exit `$LASTEXITCODE"
    $wrapperResult = Invoke-NativeTestCommand -Executable (Join-Path $PSHOME 'powershell.exe') -Arguments @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $invalidProfileCommand) -WorkingDirectory $projectRoot -StdoutPath (Join-Path $wrapperFixtureDirectory 'stdout.log') -StderrPath (Join-Path $wrapperFixtureDirectory 'stderr.log')
    Assert-Equal -Actual $wrapperResult.ExitCode -Expected 2 -Name 'WRAPPER_INVALID_PROFILE_EXIT_PROPAGATED'
    Assert-True -Condition ($wrapperResult.Stdout -match 'Usage: RUN_TESTS\.cmd') -Name 'WRAPPER_INVALID_PROFILE_USAGE'
} finally {
    Remove-Item -LiteralPath @((Join-Path $wrapperFixtureDirectory 'stdout.log'), (Join-Path $wrapperFixtureDirectory 'stderr.log')) -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $wrapperFixtureDirectory -Force -ErrorAction SilentlyContinue
}

Write-Output "Native test runner core validation: $checks checks PASS"
