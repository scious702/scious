@echo off
setlocal

cd /d "%~dp0"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "scripts\run-native-tests.ps1" -Profile "pending"
exit /b %ERRORLEVEL%
