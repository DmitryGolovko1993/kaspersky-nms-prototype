@echo off
setlocal
cd /d "%~dp0"
set "NMS_NODE=node"
where node >nul 2>nul
if not errorlevel 1 goto node_ready
set "NMS_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%NMS_NODE%" goto node_ready
echo Node.js 24 LTS is required. Install it and run setup.cmd.
pause
exit /b 1
:node_ready
if exist "build\server\index.js" goto ready
echo Build not found. Run setup.cmd first.
pause
exit /b 1
:ready
echo Local address: http://127.0.0.1:4173
echo Press Ctrl+C in this window to stop the application.
"%NMS_NODE%" build\server\index.js --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo The application stopped with an error. Read the message above.
pause
exit /b 1
