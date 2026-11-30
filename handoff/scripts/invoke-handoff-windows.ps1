param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('verify', 'references', 'restore')]
    [string]$Operation,
    [string]$Path
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

$probe = 'import sys; sys.exit(sys.version_info < (3, 9))'
$python = $null
$pythonArguments = @()
$ErrorActionPreference = 'Continue'
$launcher = Get-Command py -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($launcher) {
    & $launcher.Source -3 -X utf8 -c $probe 2>$null
    if ($LASTEXITCODE -eq 0) {
        $python = $launcher.Source
        $pythonArguments = @('-3')
    }
}
if (-not $python) {
    foreach ($command in @(Get-Command python, python3 -CommandType Application -All -ErrorAction SilentlyContinue)) {
        if ($command.Source -like '*\Microsoft\WindowsApps\*') { continue }
        & $command.Source -X utf8 -c $probe 2>$null
        if ($LASTEXITCODE -eq 0) {
            $python = $command.Source
            break
        }
    }
}
if (-not $python) { throw 'Python 3.9 or later is required. Run the Windows bootstrap or install Python and retry.' }

$arguments = $pythonArguments + @('-X', 'utf8', (Join-Path $PSScriptRoot 'handoff.py'), $Operation)
if ($Path) { $arguments += $Path }
& $python @arguments
if ($LASTEXITCODE -ne 0) { throw "GGJavaEZ handoff $Operation failed with exit code $LASTEXITCODE." }
