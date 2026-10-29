@echo off
setlocal

cd /d "%~dp0"

where pnpm >nul 2>nul
if errorlevel 1 goto :NO_PNPM

if not exist "node_modules\.bin\vite.cmd" (
  echo Installing project dependencies...
  call pnpm install
  if errorlevel 1 goto :INSTALL_FAILED
)

echo Checking the code before launch (full tests: RUN_TESTS.cmd)...
call pnpm -s lint
if errorlevel 1 goto :VERIFY_FAILED

echo Checking the graphics server and opening the game...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "scripts\play-graphics.ps1"
if errorlevel 1 goto :LAUNCH_FAILED
exit /b 0

:NO_PNPM
echo.
echo [ERROR] pnpm was not found in PATH.
echo Install/configure Node.js and pnpm first.
pause
exit /b 1

:INSTALL_FAILED
echo.
echo [ERROR] pnpm install failed.
echo.
pause
exit /b 1

:VERIFY_FAILED
echo.
echo [ERROR] The code check failed. Graphics server was not started.
echo See artifacts\test-runs for the detailed run log and summary.
echo.
pause
exit /b 1

:LAUNCH_FAILED
echo.
echo [ERROR] The graphics game could not be started safely.
echo Check whether another application is using port 5173.
echo.
pause
exit /b 1
