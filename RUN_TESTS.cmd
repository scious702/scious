@echo off
setlocal

cd /d "%~dp0"

where powershell.exe >nul 2>nul
if errorlevel 1 goto :NO_POWERSHELL

if not "%~2"=="" goto :TOO_MANY_ARGUMENTS
if "%~1"=="" (
  set "TEST_PROFILE=all"
) else (
  set "TEST_PROFILE=%~1"
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "scripts\run-native-tests.ps1" -Profile "%TEST_PROFILE%"
exit /b %ERRORLEVEL%

:NO_POWERSHELL
echo [ERROR] Windows PowerShell was not found in PATH.
exit /b 1

:TOO_MANY_ARGUMENTS
echo Usage: RUN_TESTS.cmd [all^|core^|western^|sunken^|pending]
exit /b 2
