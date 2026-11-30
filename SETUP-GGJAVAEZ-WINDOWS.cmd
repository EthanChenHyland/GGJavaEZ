@echo off
setlocal
set "GGJAVAEZ_DIR=%~dp0."
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0bootstrap-windows.ps1"
set "setup_result=%ERRORLEVEL%"
if not "%setup_result%"=="0" (
  echo.
  echo Setup stopped. Review the message above.
  pause
)
exit /b %setup_result%
