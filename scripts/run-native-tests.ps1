[CmdletBinding()]
param([string]$Profile = 'all')

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'native-test-runner-core.ps1')

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $projectRoot

try {
    $profileSteps = @(Get-NativeTestProfile -Name $Profile)
} catch {
    Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'Usage: RUN_TESTS.cmd [all|core|western|sunken|pending]'
    exit 2
}

$normalizedProfile = $Profile.Trim().ToLowerInvariant()
$startedAt = [datetimeoffset]::Now
$artifactRoot = Join-Path $projectRoot 'artifacts\test-runs'
$runDirectory = New-NativeRunDirectory -BasePath $artifactRoot -Profile $normalizedProfile -StartedAt $startedAt
$stepResults = @()
$runnerError = $null
$executionExitCode = 0
$combinedLogPath = Join-Path $runDirectory.Path 'combined.log'
$compatibilityRoot = Join-Path $projectRoot 'artifacts'
$summaryAliases = @()
if ($normalizedProfile -in @('core', 'all')) {
    $summaryAliases += @('nine-territory-gate-summary.log', 'budget-one-gate-summary.log', 'sunken-three-gates-gate-summary.log')
}
if ($normalizedProfile -eq 'sunken') { $summaryAliases += 'sunken-three-gates-gate-summary.log' }
if ($normalizedProfile -eq 'pending') { $summaryAliases += 'pending-baselines-summary.log' }
foreach ($summaryName in $summaryAliases) {
    Remove-Item -LiteralPath (Join-Path $compatibilityRoot $summaryName) -Force -ErrorAction SilentlyContinue
}

try {
    $pnpmApplication = Get-Command 'pnpm.cmd' -CommandType Application -ErrorAction Stop | Select-Object -First 1
    $nativeSteps = @($profileSteps | ForEach-Object {
        [pscustomobject]@{
            Name = $_.Name
            Executable = $pnpmApplication.Source
            Arguments = @($_.Arguments)
        }
    })
    $execution = Invoke-NativeTestSteps -Steps $nativeSteps -WorkingDirectory $projectRoot -RunDirectory $runDirectory.Path
    $stepResults = @($execution.StepResults)
    $executionExitCode = [int]$execution.ExitCode
    $combinedLogPath = $execution.CombinedLogPath
} catch {
    $executionExitCode = 1
    $runnerError = $_.Exception.Message
    $errorPath = Join-Path $runDirectory.Path 'runner-error.log'
    Set-Content -LiteralPath $errorPath -Value $runnerError -Encoding utf8
    if (-not (Test-Path -LiteralPath $combinedLogPath)) {
        Set-Content -LiteralPath $combinedLogPath -Value "[runner error]`r`n$runnerError" -Encoding utf8
    } else {
        Add-Content -LiteralPath $combinedLogPath -Value "`r`n[runner error]`r`n$runnerError" -Encoding utf8
    }
    Write-Host "[FAIL] Native runner could not complete the command: $runnerError" -ForegroundColor Red
}

$combinedLogText = if (Test-Path -LiteralPath $combinedLogPath) { Get-Content -LiteralPath $combinedLogPath -Raw } else { '' }
$evidence = Test-NativeGateEvidence -Profile $normalizedProfile -LogText $combinedLogText
$finalExitCode = if ($executionExitCode -ne 0) { $executionExitCode } elseif (-not $evidence.Passed) { 1 } else { 0 }
$completedAt = [datetimeoffset]::Now
$summary = New-NativeRunSummary -Profile $normalizedProfile -RunId $runDirectory.RunId -StartedAt $startedAt -CompletedAt $completedAt -StepResults $stepResults -Evidence $evidence -ExitCode $finalExitCode
if ($runnerError) { $summary | Add-Member -NotePropertyName RunnerError -NotePropertyValue $runnerError }
$summaryPath = Join-Path $runDirectory.Path 'summary.json'
$summary | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $summaryPath -Encoding utf8

$compatibilityLogName = switch ($normalizedProfile) {
    { $_ -in @('core', 'all') } { 'combat-slice-validation.log'; break }
    'sunken' { 'sunken-three-gates-headless-validation.log'; break }
    'pending' { 'pending-baselines-validation.log'; break }
    default { $null }
}
if ($compatibilityLogName) {
    $compatibilityText = $combinedLogText
    if ($normalizedProfile -eq 'all') {
        $coreResult = $stepResults | Where-Object Name -eq 'core' | Select-Object -First 1
        if ($coreResult) {
            $compatibilityText = "### $($coreResult.Command) (exit $($coreResult.ExitCode))`r`n"
            if (Test-Path -LiteralPath $coreResult.StdoutLogPath) { $compatibilityText += "[stdout]`r`n$(Get-Content -LiteralPath $coreResult.StdoutLogPath -Raw)`r`n" }
            if (Test-Path -LiteralPath $coreResult.StderrLogPath) { $compatibilityText += "[stderr]`r`n$(Get-Content -LiteralPath $coreResult.StderrLogPath -Raw)`r`n" }
        }
    }
    Set-Content -LiteralPath (Join-Path $compatibilityRoot $compatibilityLogName) -Value $compatibilityText -Encoding utf8
}

if ($finalExitCode -eq 0) {
    $lines = @($combinedLogText -split "`r?`n")
    if ($normalizedProfile -in @('core', 'all')) {
        $nineLines = @('[GATE] Nine Territory Meaningful Playtest evidence')
        $nineLines += @($lines | Where-Object { $_.Contains('PASS SCENARIO_22_STANDARD_HOME_REDEPLOY_FORCES_A_BORDER_COMMITMENT_CHOICE') -or $_.Contains('DIAGNOSTIC OPENING_BRANCH externalDivergence=') -or $_.Contains('DIAGNOSTIC CAMPAIGN_DEPTH three_banners_border_war') })
        Set-Content -LiteralPath (Join-Path $compatibilityRoot 'nine-territory-gate-summary.log') -Value $nineLines -Encoding utf8

        $budgetLines = @('[GATE] Budget One A/B evidence')
        $budgetLines += @($lines | Where-Object { $_.Contains('graphics behavior regressions passed') -or $_.Contains('SCENARIO_23_BUDGET_ONE') -or $_.Contains('SCENARIO_24_BUDGET_ONE') -or $_.Contains('Scenario validation: 24/24 PASS') -or $_.Contains('DIAGNOSTIC BUDGET_ONE_PACING') })
        Set-Content -LiteralPath (Join-Path $compatibilityRoot 'budget-one-gate-summary.log') -Value $budgetLines -Encoding utf8

        $sunkenLines = @('[GATE] Sunken Three Gates headless evidence')
        $sunkenLines += @($lines | Where-Object { $_.Contains('PASS STG_10 ') -or $_.Contains('PASS STG_15 ') -or $_.Contains('Sunken Three Gates headless validation: 15/15 PASS') -or $_.Contains('Presentation content validation: 7/7 PASS') })
        Set-Content -LiteralPath (Join-Path $compatibilityRoot 'sunken-three-gates-gate-summary.log') -Value $sunkenLines -Encoding utf8
    }
    if ($normalizedProfile -eq 'sunken') {
        $sunkenLines = @('[GATE] Sunken Three Gates headless runtime proof')
        $sunkenLines += @($lines | Where-Object { $_.Contains('PASS STG_09 ') -or $_.Contains('PASS STG_10 ') -or $_.Contains('PASS STG_12 ') -or $_.Contains('PASS STG_13 ') -or $_.Contains('PASS STG_14 ') -or $_.Contains('PASS STG_15 ') -or $_.Contains('Sunken Three Gates headless validation: 15/15 PASS') })
        Set-Content -LiteralPath (Join-Path $compatibilityRoot 'sunken-three-gates-gate-summary.log') -Value $sunkenLines -Encoding utf8
    }
    if ($normalizedProfile -eq 'pending') {
        $pendingLines = @('[GATE] Pending baseline evidence')
        $pendingLines += @($lines | Where-Object { $_.Contains('VISUAL ASSETS PASS:') -or $_.Contains('PASS STG_10 ') -or $_.Contains('PASS STG_15 ') -or $_.Contains('Sunken Three Gates headless validation: 15/15 PASS') -or $_.Contains('Presentation content validation: 7/7 PASS') })
        Set-Content -LiteralPath (Join-Path $compatibilityRoot 'pending-baselines-summary.log') -Value $pendingLines -Encoding utf8
    }
    Write-Host "[PASS] Native test profile '$normalizedProfile' completed."
} else {
    Write-Host "[FAIL] Native test profile '$normalizedProfile' failed with exit code $finalExitCode." -ForegroundColor Red
    foreach ($marker in $evidence.Missing) { Write-Host "[MISSING] $marker" -ForegroundColor Red }
}

Write-Host "[LOG] $combinedLogPath"
Write-Host "[SUMMARY] $summaryPath"
if ($compatibilityLogName) { Write-Host "[LATEST LOG] $(Join-Path $compatibilityRoot $compatibilityLogName)" }
exit $finalExitCode
