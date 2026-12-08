@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer and run this file again.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" call npm.cmd ci
if errorlevel 1 goto failed
call npm.cmd run build
if errorlevel 1 goto failed
set "BOBMOOD_OPEN_BROWSER=1"
call npm.cmd start
if errorlevel 1 goto failed
exit /b 0

:failed
echo BobMood could not start. See the message above.
pause
exit /b 1
