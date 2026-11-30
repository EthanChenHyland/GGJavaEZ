param([string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'invoke-handoff-windows.ps1') -Operation restore -Path $OutputDirectory
