param([string]$RestoredDirectory)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'invoke-handoff-windows.ps1') -Operation references -Path $RestoredDirectory
