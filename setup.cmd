@echo off
setlocal
cd /d "%~dp0"
set "NMS_NODE=node"
where node >nul 2>nul
if not errorlevel 1 goto node_ready
set "NMS_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%NMS_NODE%" goto node_ready
echo Node.js 24 LTS is required. Install it from https://nodejs.org/ and try again.
pause
exit /b 1
:node_ready
"%NMS_NODE%" -e "if(Number(process.versions.node.split('.')[0])!==24){console.error('Node.js 24 LTS is required');process.exit(1)}"
if errorlevel 1 goto failed
for %%I in ("%NMS_NODE%") do if exist "%%~fI" set "PATH=%%~dpI;%PATH%"
where pnpm >nul 2>nul
if not errorlevel 1 goto pnpm_global
set "NMS_PNPM=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules\pnpm\bin\pnpm.cjs"
if exist "%NMS_PNPM%" goto pnpm_runtime
where npx >nul 2>nul
if errorlevel 1 goto no_manager
call npx --yes pnpm@11.25.0 install --frozen-lockfile
if errorlevel 1 goto failed
call npx --yes pnpm@11.25.0 run build
if errorlevel 1 goto failed
goto success
:pnpm_global
call pnpm install --frozen-lockfile
if errorlevel 1 goto failed
call pnpm run build
if errorlevel 1 goto failed
goto success
:pnpm_runtime
"%NMS_NODE%" "%NMS_PNPM%" install --frozen-lockfile
if errorlevel 1 goto failed
"%NMS_NODE%" "%NMS_PNPM%" run build
if errorlevel 1 goto failed
goto success
:no_manager
echo npm/npx or pnpm is required. Reinstall Node.js with npm enabled.
goto failed
:success
echo.
echo Setup complete. Run start.cmd. Local address: http://127.0.0.1:4173
exit /b 0
:failed
echo.
echo Setup failed. Read the error above. No server was started.
pause
exit /b 1
