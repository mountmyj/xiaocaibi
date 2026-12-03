@echo off
setlocal
title XiaoCaiBi
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto no_node
where npm >nul 2>nul
if errorlevel 1 goto no_node

if not exist "node_modules" (
  echo [XiaoCaiBi] Installing dependencies for first launch...
  echo.
  call npm install
  if errorlevel 1 goto install_failed
)

echo [XiaoCaiBi] Starting dev server with LAN access...
echo.
echo Local:   http://localhost:5173/
echo Network: see the Vite output below. Allow Node.js in Windows Firewall if prompted.
echo.
call npm run dev -- --host --open
if errorlevel 1 goto run_failed

echo.
echo [XiaoCaiBi] Dev server stopped.
pause
exit /b 0

:no_node
echo.
echo [ERROR] Node.js or npm was not found.
echo Install Node.js 20 or newer from https://nodejs.org/ and try again.
echo.
pause
exit /b 1

:install_failed
echo.
echo [ERROR] Dependency installation failed. Check your network and retry.
echo.
pause
exit /b 1

:run_failed
echo.
echo [ERROR] Failed to start the dev server. See the message above.
echo.
pause
exit /b 1
