param([switch]$ProductChecks)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Set-Location -LiteralPath $root

function Run-Native([string]$Tool, [string[]]$Arguments) {
    $ErrorActionPreference = 'Continue'
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool failed with exit code $LASTEXITCODE." }
}
function Assert-That($Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}
function Assert-Throws([scriptblock]$Action, [string]$Pattern) {
    try { & $Action } catch {
        if ($_.Exception.Message -like "*$Pattern*") { return }
        throw
    }
    throw "Expected setup to stop with $Pattern."
}
# Hosted Windows runners have less disk than a full evidence checkout requires.
# Shadow only the disk query for the isolated, small local fixture.
function Get-PSDrive {
    param($Name, $PSProvider)
    if ($script:testFree -ne $null) { [pscustomobject]@{ Free = $script:testFree } }
    else { Microsoft.PowerShell.Management\Get-PSDrive @PSBoundParameters }
}
$script:testFree = $null

$bootstrap = Join-Path $root 'bootstrap-windows.ps1'
$source = Get-Content -LiteralPath $bootstrap -Raw
$parseErrors = $null
[System.Management.Automation.Language.Parser]::ParseInput($source, [ref]$null, [ref]$parseErrors) | Out-Null
Assert-That ($parseErrors.Count -eq 0) 'PowerShell syntax did not parse.'
Write-Host "A PASS syntax under PowerShell $($PSVersionTable.PSVersion)"

$longest = Run-Native git @('ls-files', '--', 'evidence/screenshots/files') |
    Sort-Object -Property Length -Descending | Select-Object -First 1
Assert-That ($longest.Length -ge 176) 'No representative long screenshot path found.'
Run-Native git @('config', '--local', 'core.longpaths', 'true')
Run-Native git @('lfs', 'install', '--local')
Run-Native git @('lfs', 'pull', "--include=evidence/references/*,$longest", '--exclude=', 'origin')
$manifest = Import-Csv -LiteralPath 'evidence/screenshots/manifests/CANONICAL.csv' -Encoding UTF8
$selected = $manifest | Where-Object { $_.canonical_evidence_path -eq $longest }
Assert-That ((Get-FileHash -LiteralPath $longest).Hash -eq $selected.sha256) 'Remote screenshot hash differed.'
& (Join-Path $root 'handoff/scripts/restore-root-references.ps1')
$referenceRows = @(Import-Csv -LiteralPath 'evidence/references/REFERENCES.csv' -Encoding UTF8)
$rootRows = @($referenceRows | Where-Object { $_.expected_root_path })
Assert-That ($rootRows.Count -eq 5) 'Expected five restored roots.'
foreach ($row in $referenceRows) {
    Assert-That ((Get-FileHash -LiteralPath $row.canonical_evidence_path).Hash -eq $row.sha256) 'Remote reference hash differed.'
    if ($row.expected_root_path) {
        $name = $row.expected_root_path
        Assert-That ((Get-FileHash -LiteralPath $name).Hash -eq $row.sha256) "Root copy $name differed."
        Assert-That ((Run-Native git @('ls-files', '--others', '--exclude-standard', '--', $name)) -eq $name) "Root $name was not untracked."
    }
}
Run-Native python @('-X', 'utf8', '-c',
    "import runpy; a=runpy.run_path('handoff/scripts/handoff.py'); p=a['archive_parts'](); assert len(p)==13; print('13 real archive parts recognized in order')")
Assert-Throws { & (Join-Path $root 'handoff/scripts/verify-handoff.ps1') } 'verify failed'
Write-Host 'H/L PASS actual GitHub LFS bytes for 18 references and the longest screenshot on Windows.'
Write-Host 'J metadata PASS all real archive part names, sizes, order and checkpoint SHA. Pointer-only archive correctly rejected.'

if ($ProductChecks) {
    Run-Native npm.cmd @('ci', '--include=dev')
    foreach ($check in @('typecheck', 'typecheck:reference', 'lint', 'build')) {
        Run-Native npm.cmd @('run', $check)
        Write-Host "PRODUCT PASS $check"
    }
}

$base = Join-Path $env:RUNNER_TEMP 'GG Windows'
$fixture = Join-Path $base 'remote'
$profileFixture = 'Test User ' + [char]0x00e9
$target = Join-Path (Join-Path $base $profileFixture) 'GGJavaEZ'
$restore = Join-Path (Split-Path -Parent $target) 'GGJavaEZ-handoff-restore'
$env:GGJAVAEZ_DIR = $target
$script:testFree = 125000000000L
Run-Native python @('-X', 'utf8', (Join-Path $PSScriptRoot 'windows_fixture.py'), $root, $fixture, $longest)
Run-Native git @('-C', $fixture, 'init', '--initial-branch=main')
Run-Native git @('-C', $fixture, 'config', 'user.name', 'GGJavaEZ Setup Test')
Run-Native git @('-C', $fixture, 'config', 'user.email', 'setup-test@example.invalid')
Run-Native git @('-C', $fixture, 'add', '--all')
Run-Native git @('-C', $fixture, 'commit', '-qm', 'Create the setup fixture')
$fixtureUrl = [Uri]::new($fixture).AbsoluteUri
$env:GIT_CONFIG_COUNT = '1'
$env:GIT_CONFIG_KEY_0 = "url.$fixtureUrl.insteadOf"
$env:GIT_CONFIG_VALUE_0 = 'https://github.com/EthanChenHyland/GGJavaEZ.git'

# Exercise the exact string/pipeline mode against a small local Git remote.
Assert-That (-not (Test-Path -LiteralPath $target)) 'Target must start absent.'
$source | Invoke-Expression
Assert-That ((Run-Native git @('-C', $target, 'config', '--local', 'core.longpaths')) -eq 'true') 'Missing checkout long-path setting.'
Assert-That ((Get-FileHash -LiteralPath (Join-Path $target $longest)).Hash -eq $selected.sha256) 'Longest image was not verified in the spaced checkout.'
Assert-That (-not (Test-Path -LiteralPath $restore)) 'Default setup unexpectedly extracted the archive.'
Write-Host 'B/I/K PASS bootstrap from a string into an absent target with spaces and Unicode, real Python corpus verifier on a reduced inventory.'

# A second run adopts a remote fast-forward and preserves a local branch and untracked bytes.
$stamp = Join-Path $target 'node_modules/.ggjavaez-windows-setup'
$stampTime = (Get-Item -LiteralPath $stamp -Force).LastWriteTimeUtc
$referenceTime = (Get-Item -LiteralPath (Join-Path $target $rootRows[0].expected_root_path)).LastWriteTimeUtc
$note = Join-Path $target 'keep me.txt'
[IO.File]::WriteAllText($note, 'preserve local bytes')
Run-Native git @('-C', $target, 'switch', '-c', 'keep-local-branch')
[IO.File]::AppendAllText((Join-Path $fixture 'README.md'), "remote fast-forward`n")
Run-Native git @('-C', $fixture, 'commit', '-qam', 'Advance fixture main')
$env:GGJAVAEZ_RESTORE_HANDOFF = '1'
$source | Invoke-Expression
Assert-That ((Run-Native git @('-C', $target, 'rev-parse', 'HEAD')) -eq
    (Run-Native git @('-C', $fixture, 'rev-parse', 'HEAD'))) 'Existing clone was not fast-forwarded.'
Assert-That ((Run-Native git @('-C', $target, 'branch', '--show-current')) -eq 'main') 'Existing clone did not return to main.'
Run-Native git @('-C', $target, 'show-ref', '--verify', '--quiet', 'refs/heads/keep-local-branch')
Assert-That ((Get-Item -LiteralPath $stamp -Force).LastWriteTimeUtc -eq $stampTime) 'npm dependencies were reinstalled.'
Assert-That ((Get-Item -LiteralPath (Join-Path $target $rootRows[0].expected_root_path)).LastWriteTimeUtc -eq
    $referenceTime) 'Existing root file was replaced.'
Assert-That ([IO.File]::ReadAllText($note) -eq 'preserve local bytes') 'Existing untracked file changed.'
Push-Location -LiteralPath $target
try { Run-Native python @('-X', 'utf8', 'fixture-verify-restore.py', $restore) } finally { Pop-Location }
$source | Invoke-Expression
$env:GGJAVAEZ_RESTORE_HANDOFF = $null
Write-Host 'C/E/J PASS existing checkout, idempotent npm/root/restore, untracked bytes, full fixture archive and extended Windows paths.'

$readme = Join-Path $target 'README.md'
[IO.File]::AppendAllText($readme, "tracked local edit`n")
$dirtyHash = (Get-FileHash -LiteralPath $readme).Hash
Assert-Throws { $source | Invoke-Expression } 'Tracked changes'
Assert-That ((Get-FileHash -LiteralPath $readme).Hash -eq $dirtyHash) 'Tracked edit changed.'
$ErrorActionPreference = 'Continue'
$launcherOutput = '' | & (Join-Path $target 'SETUP-GGJAVAEZ-WINDOWS.cmd') 2>&1 | Out-String
$exit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
Assert-That ($exit -ne 0 -and $launcherOutput -match 'Tracked changes') "CMD launcher did not report the error: $launcherOutput"
Write-Host 'D PASS dirty checkout refused with local bytes intact, including through the CMD launcher.'

$env:GGJAVAEZ_DIR = Join-Path $base 'low disk'
$script:testFree = 100000000L
Assert-Throws { $source | Invoke-Expression } 'Free more space'
Assert-That (-not (Test-Path -LiteralPath $env:GGJAVAEZ_DIR)) 'Low disk created the checkout.'
Write-Host 'G PASS disk preflight refused before clone.'

# WinGet and Git LFS probes are simulated here to avoid modifying the runner.
$script:testFree = 125000000000L
$env:GGJAVAEZ_DIR = Join-Path $base 'missing LFS'
$shim = Join-Path $base 'shim'
[void][IO.Directory]::CreateDirectory($shim)
$originalGit = (Get-Command git.exe -CommandType Application | Select-Object -First 1).Source
[IO.File]::WriteAllText((Join-Path $shim 'git.cmd'),
    "@echo off`r`nif `"%~1`"==`"lfs`" exit /b 1`r`n`"$originalGit`" %*`r`n")
$env:GGJAVAEZ_WINGET_LOG = Join-Path $shim 'winget.txt'
[IO.File]::WriteAllText((Join-Path $shim 'winget.cmd'),
    "@echo off`r`n> `"%GGJAVAEZ_WINGET_LOG%`" echo %*`r`nexit /b 23`r`n")
$env:Path = "$shim;$env:Path"
Assert-Throws { $source | Invoke-Expression } 'exited with code 23'
Assert-That ((Get-Content -LiteralPath $env:GGJAVAEZ_WINGET_LOG -Raw) -match 'install --id GitHub.GitLFS') 'Missing LFS did not use the official WinGet package.'
Assert-That (-not (Test-Path -LiteralPath $env:GGJAVAEZ_DIR)) 'Missing LFS created the checkout.'
Write-Host 'F PASS missing LFS invoked the intended installer and handled a refused install.'
# The final native command deliberately failed in the asserted installer test.
exit 0
