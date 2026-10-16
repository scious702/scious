@echo off
setlocal

cd /d "%~dp0"

where pnpm >nul 2>nul
if errorlevel 1 goto :NO_PNPM

chcp 65001 >nul
title Regional Control Strategy - Human Play

echo.
echo ========================================
echo   Regional Control Strategy - Human Play
echo ========================================
echo   Default seed: 42
echo   Choose scenario and faction in game.
echo ========================================
echo.

call pnpm play:human
set "EXIT_CODE=%ERRORLEVEL%"
goto :DONE

:NO_PNPM
set "EXIT_CODE=1"
echo.
echo [ERROR] pnpm was not found in PATH.
echo Install/configure Node.js and pnpm first.

:DONE
echo.
if not "%EXIT_CODE%"=="0" echo Game exited with error code %EXIT_CODE%.
if "%EXIT_CODE%"=="0" echo Human Play finished.
echo.
pause
exit /b %EXIT_CODE%
