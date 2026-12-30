@echo off
setlocal
cd /d "%~dp0"
if exist "runtime\node.exe" (
  "runtime\node.exe" host\start.mjs
) else (
  node host\start.mjs
)
if errorlevel 1 pause
endlocal
