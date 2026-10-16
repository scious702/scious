param(
    [int]$Port = 5173,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$url = "http://127.0.0.1:$Port/"
$indexPath = Join-Path $projectRoot 'index.html'

try {
    $indexHtml = [System.IO.File]::ReadAllText($indexPath, [System.Text.Encoding]::UTF8)
    $titleMatch = [regex]::Match($indexHtml, '<title>([^<]+)</title>')
    if (-not $titleMatch.Success) {
        throw "Could not find the game title in $indexPath."
    }
    $expectedTitle = [System.Net.WebUtility]::HtmlDecode($titleMatch.Groups[1].Value.Trim())
} catch {
    [Console]::Error.WriteLine("[ERROR] Could not identify this game's page: $($_.Exception.Message)")
    exit 1
}

function Test-ListenerPort([int]$CandidatePort) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $connectTask = $client.ConnectAsync('127.0.0.1', $CandidatePort)
        $null = $connectTask.Wait(500)
        return $client.Connected
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

function Test-GamePage {
    $client = New-Object System.Net.WebClient
    try {
        $bytes = $client.DownloadData($url)
        $content = [System.Text.Encoding]::UTF8.GetString($bytes)
        $titlePattern = '<title>\s*' + [regex]::Escape($expectedTitle) + '\s*</title>'
        return $content -match $titlePattern
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

if (Test-ListenerPort -CandidatePort $Port) {
    if (-not (Test-GamePage)) {
        [Console]::Error.WriteLine("[ERROR] Port $Port is occupied by another application, so the game was not opened. Close that app and retry.")
        exit 1
    }
    Write-Output "Game page verified on port $Port; reusing the running server."
} else {
    try {
        $commandLine = '/c start "Regional Control Strategy Server" cmd /k pnpm dev:graphics'
        Start-Process -FilePath $env:ComSpec -ArgumentList $commandLine -WorkingDirectory $projectRoot | Out-Null
    } catch {
        [Console]::Error.WriteLine("[ERROR] Could not start the graphics server: $($_.Exception.Message)")
        exit 1
    }

    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    $ready = $false
    while ([DateTime]::UtcNow -lt $deadline) {
        if (Test-GamePage) {
            $ready = $true
            break
        }
        Start-Sleep -Milliseconds 250
    }

    if (-not $ready) {
        [Console]::Error.WriteLine("[ERROR] The game did not become ready at $url within 30 seconds. Check the server window and port $Port.")
        exit 1
    }
    Write-Output "Game page verified at $url."
}

if (-not $NoBrowser) {
    Start-Process -FilePath $url
}

exit 0
