$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'invoke-handoff-windows.ps1') -Operation verify
