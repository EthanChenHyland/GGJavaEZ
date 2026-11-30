# The script block runs in its own scope, including when piped to Invoke-Expression.
& {
    Set-StrictMode -Version Latest
    $ErrorActionPreference = 'Stop'
    $PSNativeCommandUseErrorActionPreference = $false
    $repoUrl = 'https://github.com/EthanChenHyland/GGJavaEZ.git'
    $stage = 'checking prerequisites'
    $checkoutLocation = $false
    $payloadBytes = 23550000000L
    $reserveBytes = 12900000000L
    $extractionBytes = 50000000000L

    function Invoke-Checked([string]$Tool, [string[]]$Arguments) {
        # Windows PowerShell can turn redirected native stderr into ErrorRecords.
        $ErrorActionPreference = 'Continue'
        & $Tool @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "$(Split-Path -Leaf $Tool) exited with code $LASTEXITCODE. See its output above."
        }
    }

    function Find-Application([string]$Name) {
        $command = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($null -ne $command) { return $command.Source }
    }

    function Update-ToolPath {
        $paths = @($env:Path,
            [Environment]::GetEnvironmentVariable('Path', 'Machine'),
            [Environment]::GetEnvironmentVariable('Path', 'User'))
        foreach ($base in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA)) {
            if ($base) {
                foreach ($suffix in @('Git\cmd', 'nodejs', 'Git LFS', 'Programs\Git\cmd',
                        'Programs\Python\Python313', 'Microsoft\WinGet\Links', 'Microsoft\WindowsApps')) {
                    $dir = Join-Path $base $suffix
                    if ([IO.Directory]::Exists($dir)) { $paths += $dir }
                }
            }
        }
        $env:Path = (($paths -join ';') -split ';' | Where-Object { $_ } | Select-Object -Unique) -join ';'
    }

    function Install-Prerequisite([string]$Package, [string]$Description, [switch]$UserScope) {
        $winget = Find-Application 'winget'
        if (-not $winget) {
            throw "$Description is required. Install it or get Microsoft App Installer (WinGet), then rerun."
        }
        Write-Host "Installing $Description using WinGet. Its official installer may request UAC approval."
        $arguments = @('install', '--id', $Package, '--exact', '--source', 'winget',
            '--accept-source-agreements', '--accept-package-agreements')
        if ($UserScope) { $arguments += @('--scope', 'user') }
        Invoke-Checked $winget $arguments
        Update-ToolPath
    }

    function Test-GitLfs([string]$Git) {
        $ErrorActionPreference = 'Continue'
        & $Git lfs version 2>$null | Out-Null
        return ($LASTEXITCODE -eq 0)
    }

    function Assert-CleanCheckout {
        $changes = @(Invoke-Checked $git @('status', '--porcelain', '--untracked-files=no'))
        if ($changes.Count) {
            $changes | ForEach-Object { Write-Host $_ }
            throw "Tracked changes in $target. Commit or stash them before rerunning."
        }
        foreach ($operation in @('MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-apply', 'rebase-merge', 'sequencer')) {
            $state = Invoke-Checked $git @('rev-parse', '--git-path', $operation)
            if (Test-Path -LiteralPath $state) { throw "A Git operation is in progress in $target. Finish it before rerunning." }
        }
    }

    function Get-LocalDrive([string]$Directory) {
        $root = [IO.Path]::GetPathRoot($Directory)
        if ($root -notmatch '^[A-Za-z]:\\$') {
            throw "Choose a local drive path with GGJAVAEZ_DIR. Current path is $Directory."
        }
        return $root.Substring(0, 1)
    }

    function Assert-FreeSpace([string]$Directory, [long]$Required) {
        $drive = Get-LocalDrive $Directory
        $free = (Get-PSDrive -Name $drive -PSProvider FileSystem).Free
        if ($null -eq $free) { throw "Could not measure available space on ${drive}: for $Directory." }
        Write-Host ('Drive {0}: has {1:N1} GB free. Setup needs {2:N1} GB for {3}.' -f
            $drive, ($free / 1e9), ($Required / 1e9), $Directory)
        if ($free -lt $Required) {
            throw "Free more space on ${drive}: for $target or set GGJAVAEZ_DIR to a directory on another drive."
        }
    }

    function Get-TreeBytes([string[]]$Paths) {
        $directories = New-Object 'System.Collections.Generic.Stack[string]'
        foreach ($folder in $Paths) {
            if ([IO.Directory]::Exists($folder)) {
                $item = Get-Item -LiteralPath $folder -Force
                if (-not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { $directories.Push($item.FullName) }
            }
        }
        $total = 0L
        while ($directories.Count) {
            foreach ($item in Get-ChildItem -LiteralPath ($directories.Pop()) -Force) {
                if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
                if ($item.PSIsContainer) { $directories.Push($item.FullName) }
                else { $total += $item.Length }
            }
        }
        return $total
    }

    function Find-Python {
        $ErrorActionPreference = 'Continue'
        $probe = 'import sys; sys.exit(1) if sys.version_info < (3, 9) else print(sys.executable)'
        $launcher = Find-Application 'py'
        if ($launcher) {
            $resolved = & $launcher -3 -X utf8 -c $probe 2>$null
            if ($LASTEXITCODE -eq 0 -and $resolved -and [IO.File]::Exists($resolved)) { return $resolved }
        }
        foreach ($command in @(Get-Command python, python3 -CommandType Application -All -ErrorAction SilentlyContinue)) {
            if ($command.Source -like '*\Microsoft\WindowsApps\*') { continue }
            $resolved = & $command.Source -X utf8 -c $probe 2>$null
            if ($LASTEXITCODE -eq 0 -and $resolved -and [IO.File]::Exists($resolved)) { return $resolved }
        }
    }

    function Find-Node24 {
        $ErrorActionPreference = 'Continue'
        foreach ($command in @(Get-Command node.exe -CommandType Application -All -ErrorAction SilentlyContinue)) {
            $version = & $command.Source --version 2>$null
            $npmCandidate = Join-Path (Split-Path -Parent $command.Source) 'npm.cmd'
            if ($LASTEXITCODE -eq 0 -and $version -match '^v24\.' -and [IO.File]::Exists($npmCandidate)) {
                return $command.Source
            }
        }
    }

    function Find-ProjectJdk {
        $detector = @'
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { detectJdk } from './server/jdk.mjs';

const homes = new Set([process.env.JAVA_HOME, undefined]);
const vendors = ['Eclipse Adoptium', 'Microsoft', 'Java', 'Zulu'];
for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean)) {
  for (const vendor of vendors) {
    const directory = join(base, vendor);
    for (const name of await readdir(directory).catch(() => [])) {
      if (/^(jdk|zulu)[-_]?\d/i.test(name)) homes.add(join(directory, name));
    }
  }
}
const supported = [17, 21, 26];
const results = new Map();
for (const home of homes) {
  if (home === '') continue;
  const jdk = await detectJdk(home);
  const major = Number(jdk.version?.split(/[._+]/)[0]);
  if (jdk.available && supported.includes(major) && !results.has(major)) results.set(major, jdk);
}
const selected = supported.map(major => results.get(major)).find(Boolean);
console.log(JSON.stringify(selected ?? null));
'@
        $result = $detector | & $node --input-type=module -
        if ($LASTEXITCODE -ne 0) { throw 'The project Java detector could not initialize.' }
        return (ConvertFrom-Json -InputObject $result)
    }

    $originalEncoding = [Console]::OutputEncoding
    try {
        if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
            throw 'This bootstrap is for native Windows PowerShell.'
        }
        [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
        $target = $env:GGJAVAEZ_DIR
        if (-not $target) { $target = Join-Path $env:USERPROFILE 'Developer\GGJavaEZ' }
        if ($target -notmatch '^[A-Za-z]:[\\/]') {
            throw 'Set GGJAVAEZ_DIR to an absolute path on a local drive, such as D:\Code\GGJavaEZ.'
        }
        $target = [IO.Path]::GetFullPath($target).TrimEnd('\')
        $drive = Get-LocalDrive $target
        if ($target.Length -le 3 -or ($target.Length + 1 + 176) -gt 240) {
            throw "The selected checkout path is too long or is a drive root ($target). Choose a shorter GGJAVAEZ_DIR, such as ${drive}:\Dev\GGJavaEZ."
        }
        Write-Host "GGJavaEZ setup target $target"
        $parent = Split-Path -Parent $target
        $restoreDir = Join-Path $parent 'GGJavaEZ-handoff-restore'
        $restoreMarker = Join-Path $restoreDir '.ggjavaez-setup-complete'
        $restore = $env:GGJAVAEZ_RESTORE_HANDOFF
        if ($restore -and $restore -notin @('0', '1')) { throw 'Set GGJAVAEZ_RESTORE_HANDOFF to 0 or 1.' }
        $extract = $restore -eq '1'
        if ($extract -and (Test-Path -LiteralPath $restoreDir)) {
            if (-not ((Test-Path -LiteralPath $restoreMarker -PathType Leaf) -and
                (Test-Path -LiteralPath (Join-Path $restoreDir 'GGJavaEZ-handoff') -PathType Container) -and
                (Test-Path -LiteralPath (Join-Path $restoreDir 'GGJavaEZ-handoff.tar.gz') -PathType Leaf))) {
                throw "A restore already exists at $restoreDir. Preserve it and rerun without extraction, or move it before requesting another restore."
            }
            $extract = $false
        }
        $extra = if ($extract) { $extractionBytes } else { 0L }
        $existing = Test-Path -LiteralPath (Join-Path $target '.git')
        if (-not $existing) {
            if ((Test-Path -LiteralPath $target) -and
                (-not (Test-Path -LiteralPath $target -PathType Container) -or
                    @(Get-ChildItem -LiteralPath $target -Force).Count)) {
                throw "The target contains files. Choose an empty directory with GGJAVAEZ_DIR."
            }
            Assert-FreeSpace $target (2 * $payloadBytes + $reserveBytes + $extra)
        }

        $stage = 'preparing Git for Windows and Git LFS'
        Update-ToolPath
        $git = Find-Application 'git'
        if (-not $git) {
            Install-Prerequisite 'Git.Git' 'Git for Windows' -UserScope
            $git = Find-Application 'git'
            if (-not $git) { throw 'Open a new PowerShell window to refresh PATH, then rerun.' }
        }
        if (-not (Test-GitLfs $git)) {
            Install-Prerequisite 'GitHub.GitLFS' 'Git LFS'
            if (-not (Test-GitLfs $git)) { throw 'Open a new PowerShell window and rerun after Git LFS is on PATH.' }
        }

        $stage = 'checking out canonical main'
        $skipSmudge = $env:GIT_LFS_SKIP_SMUDGE
        try {
            $env:GIT_LFS_SKIP_SMUDGE = '1'
            if (-not $existing) {
                [void][IO.Directory]::CreateDirectory($parent)
                Invoke-Checked $git @('clone', '--branch', 'main', '--single-branch',
                    '--config', 'core.longpaths=true', $repoUrl, $target)
            }
            Push-Location -LiteralPath $target
            $checkoutLocation = $true
            $topLevel = Invoke-Checked $git @('rev-parse', '--show-toplevel')
            if ([IO.Path]::GetFullPath($topLevel).TrimEnd('\') -ne $target) {
                throw "Choose the root of the GGJavaEZ checkout ($target)."
            }
            $origin = Invoke-Checked $git @('config', '--get', 'remote.origin.url')
            if ($origin -notmatch '^(https://github\.com/|git@github\.com:|ssh://git@github\.com/)EthanChenHyland/GGJavaEZ(?:\.git)?$') {
                throw "The origin at $target must point to EthanChenHyland/GGJavaEZ."
            }
            Assert-CleanCheckout
            Invoke-Checked $git @('config', '--local', 'core.longpaths', 'true')
            Invoke-Checked $git @('lfs', 'install', '--local')
            Invoke-Checked $git @('fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main')
            & $git show-ref --verify --quiet refs/heads/main
            if ($LASTEXITCODE -eq 0) {
                & $git merge-base --is-ancestor refs/heads/main refs/remotes/origin/main
                if ($LASTEXITCODE -ne 0) { throw "Local main has commits outside origin/main in $target." }
                if ((Invoke-Checked $git @('branch', '--show-current')) -ne 'main') {
                    Invoke-Checked $git @('switch', '--no-overwrite-ignore', 'main')
                }
                Invoke-Checked $git @('merge', '--ff-only', '--no-overwrite-ignore', 'origin/main')
            } elseif ($LASTEXITCODE -eq 1) {
                Invoke-Checked $git @('switch', '--no-overwrite-ignore', '--track', '-c', 'main', 'origin/main')
            } else {
                throw 'Git could not check the local main branch.'
            }
        } finally {
            $env:GIT_LFS_SKIP_SMUDGE = $skipSmudge
        }
        $longest = (Invoke-Checked $git @('-c', 'core.quotePath=false', 'ls-files') |
            ForEach-Object { $_.Length } | Measure-Object -Maximum).Maximum
        if (($target.Length + 1 + $longest) -gt 240) {
            throw 'This checkout exceeds the Windows path budget. Choose a shorter GGJAVAEZ_DIR.'
        }

        $stage = 'checking capacity for the working tree and LFS cache'
        $mediaRow = Invoke-Checked $git @('lfs', 'env') | Select-String '^LocalMediaDir='
        if (-not $mediaRow) { throw 'Could not determine the local Git LFS cache directory.' }
        $media = [IO.Path]::GetFullPath(($mediaRow.Line -split '=', 2)[1])
        $cacheDrive = Get-LocalDrive $media
        $workingPaths = @('evidence\screenshots\files', 'evidence\references', 'handoff\archive', 'node_modules', 'dist') |
            ForEach-Object { Join-Path $target $_ }
        $workNeeded = [Math]::Max(4000000000L, $payloadBytes + $reserveBytes - (Get-TreeBytes $workingPaths))
        $cacheNeeded = [Math]::Max(0L, $payloadBytes - (Get-TreeBytes @($media)))
        if ($cacheDrive -eq $drive) { $workNeeded += $cacheNeeded }
        else { Assert-FreeSpace $media $cacheNeeded }
        Assert-FreeSpace $target ($workNeeded + $extra)
        if ($extract -and ([IO.DriveInfo]::new("${drive}:\")).DriveFormat -ne 'NTFS') {
            throw 'Full handoff extraction requires NTFS for its preserved filenames and hard links. Rerun with an NTFS target.'
        }

        $stage = 'preparing Python 3.9 or later'
        $python = Find-Python
        if (-not $python) {
            Install-Prerequisite 'Python.Python.3.13' 'Python 3.13' -UserScope
            $python = Find-Python
            if (-not $python) { throw 'Open a new PowerShell window and rerun after Python installation.' }
        }
        Invoke-Checked $python @('--version')

        $stage = 'preparing Node 24 and npm'
        $node = Find-Node24
        if (-not $node) {
            Install-Prerequisite 'OpenJS.NodeJS.24' 'Node 24 with npm'
            $node = Find-Node24
            if (-not $node) { throw 'Open a new PowerShell window and rerun with Node 24 and npm available.' }
        }
        $nodeDir = Split-Path -Parent $node
        $env:Path = "$nodeDir;$env:Path"
        $npm = Join-Path $nodeDir 'npm.cmd'
        Invoke-Checked $node @('--version')
        $npmVersion = Invoke-Checked $npm @('--version')
        Write-Host "npm $npmVersion"

        $stage = 'finding a complete JDK with the project Java detector'
        $jdk = Find-ProjectJdk
        if (-not $jdk) {
            Install-Prerequisite 'EclipseAdoptium.Temurin.17.JDK' 'Eclipse Temurin JDK 17'
            $jdk = Find-ProjectJdk
            if (-not $jdk) { throw 'A JDK with matching java and javac (17, 21, or 26) is required.' }
        }
        $env:JAVA_HOME = $jdk.home
        Write-Host "Verified JDK $($jdk.version) at $env:JAVA_HOME"

        $stage = 'downloading all Git LFS content'
        Write-Host 'Downloading missing LFS objects. A new cache can require about 23.5 GB.'
        Invoke-Checked $git @('lfs', 'pull', '--include=', '--exclude=', 'origin')

        $stage = 'verifying evidence, restoring root references, and verifying the archive'
        $corpus = @(Invoke-Checked $python @('-X', 'utf8', 'evidence/scripts/corpus.py', 'verify')) -join "`n"
        $verified = ConvertFrom-Json -InputObject $corpus
        Write-Host "$($verified.matched_screenshot_hashes) canonical screenshots and $($verified.matched_reference_hashes) references verified"
        Invoke-Checked $python @('-X', 'utf8', 'handoff/scripts/handoff.py', 'references')
        $rootPaths = @(Import-Csv -LiteralPath 'evidence/references/REFERENCES.csv' -Encoding UTF8 |
            Where-Object { $_.expected_root_path } | ForEach-Object { $_.expected_root_path })
        $untracked = @(Invoke-Checked $git (@('-c', 'core.quotePath=false', 'ls-files',
            '--others', '--exclude-standard', '--') + $rootPaths))
        if ($rootPaths.Count -ne 5 -or @($rootPaths | Where-Object { $_ -notin $untracked }).Count) {
            throw 'The five root references must be present as untracked files.'
        }
        Invoke-Checked $python @('-X', 'utf8', 'handoff/scripts/handoff.py', 'verify')
        if ($restore -eq '1') {
            $stage = 'restoring the optional full handoff'
            $archiveStamp = (Get-FileHash -LiteralPath 'handoff/manifest/ARCHIVE.txt' -Algorithm SHA256).Hash
            if ($extract) {
                Invoke-Checked $python @('-X', 'utf8', 'handoff/scripts/handoff.py', 'restore', $restoreDir)
                New-Item -Path $restoreMarker -ItemType File -Value $archiveStamp | Out-Null
            } elseif ([IO.File]::ReadAllText($restoreMarker).Trim() -ne $archiveStamp) {
                throw "The existing restore at $restoreDir belongs to a different archive."
            } else {
                Write-Host "Complete handoff already restored at $restoreDir"
            }
        }

        $stage = 'installing locked npm dependencies'
        $modules = Join-Path $target 'node_modules'
        $stamp = Join-Path $modules '.ggjavaez-windows-setup'
        foreach ($entry in @($modules, $stamp)) {
            if ((Test-Path -LiteralPath $entry) -and
                ((Get-Item -LiteralPath $entry -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                throw "Move the linked path $entry aside before installing dependencies."
            }
        }
        $fingerprint = @((Get-FileHash -LiteralPath @('package.json', 'package-lock.json')).Hash
            (Invoke-Checked $node @('-p', 'JSON.stringify([process.version,process.arch])'))
            $npmVersion) -join "`n"
        $reuse = $false
        if ((Test-Path -LiteralPath $stamp -PathType Leaf) -and [IO.File]::ReadAllText($stamp) -eq $fingerprint) {
            & $npm ls --all --include=dev --offline --silent *> $null
            $reuse = $LASTEXITCODE -eq 0
        }
        if ($reuse) { Write-Host 'Locked npm dependencies are already installed.' }
        else {
            Invoke-Checked $npm @('ci', '--include=dev')
            [void][IO.Directory]::CreateDirectory($modules)
            [IO.File]::WriteAllText($stamp, $fingerprint)
        }
        foreach ($check in @('typecheck', 'typecheck:reference', 'lint', 'build')) {
            $stage = "running npm run $check"
            Invoke-Checked $npm @('run', $check)
            Write-Host "$check passed."
        }

        $stage = 'verifying the final Git state'
        Assert-CleanCheckout
        $head = Invoke-Checked $git @('rev-parse', 'HEAD')
        $main = Invoke-Checked $git @('rev-parse', 'refs/heads/main')
        $remoteMain = Invoke-Checked $git @('rev-parse', 'refs/remotes/origin/main')
        if ((Invoke-Checked $git @('branch', '--show-current')) -ne 'main' -or $head -ne $main -or $head -ne $remoteMain) {
            throw 'The checkout did not finish on canonical main.'
        }
        Invoke-Checked $git @('status', '--short', '--branch')
        Write-Host "HEAD, main, and origin/main $head"
        Write-Host "GGJavaEZ setup is ready at $target"
        Write-Host 'Next, open the checkout in Claude Code and ask it to read handoff/CLAUDE-BLOCKER-PROMPT.md and begin the independent blocker diagnosis.'
        $quoted = "'" + $target.Replace("'", "''") + "'"
        if (Find-Application 'code') { Write-Host "VS Code  code $quoted" }
        if (Find-Application 'claude') { Write-Host "Claude Code  Set-Location -LiteralPath $quoted; claude" }
    } catch {
        throw "GGJavaEZ setup stopped while ${stage}. $($_.Exception.Message) Resolve the issue and rerun the same command."
    } finally {
        if ($checkoutLocation) { Pop-Location }
        [Console]::OutputEncoding = $originalEncoding
    }
}
