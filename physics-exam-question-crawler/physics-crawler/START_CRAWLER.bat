@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Junior High Physics Question Crawler
echo ==================================================
echo   Junior High Physics Question Crawler
echo   (double-click to run; first run installs things)
echo ==================================================
echo.

rem ---------- 1. Node.js ----------
set "NODE_DIR=%~dp0runtime\node"
where node >nul 2>nul
if errorlevel 1 goto try_local_node
node -e "process.exit(parseInt(process.versions.node)>=18?0:1)" >nul 2>nul
if errorlevel 1 goto try_local_node
echo [ok] Node.js found on this PC.
goto have_node

:try_local_node
if exist "%NODE_DIR%\node.exe" goto use_local_node
echo [setup] Node.js 18+ not found. Downloading a portable copy (about 30 MB, one time only) ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-node.ps1"
if errorlevel 1 goto fail_node
:use_local_node
set "PATH=%NODE_DIR%;%PATH%"
echo [ok] Using portable Node.js in runtime\node
:have_node
node -v

rem ---------- 2. dependencies ----------
if exist "node_modules\cheerio\package.json" if exist "node_modules\katex\package.json" goto deps_ok
echo.
echo [setup] Installing dependencies (cheerio, katex) ...
call npm install --no-audit --no-fund --registry=https://registry.npmmirror.com
if not errorlevel 1 goto deps_ok
echo [setup] Mirror failed, retrying with the official npm registry ...
call npm install --no-audit --no-fund --registry=https://registry.npmjs.org
if errorlevel 1 goto fail_npm
:deps_ok
echo [ok] Dependencies ready.

rem ---------- 3. run ----------
echo.
echo [run] Starting crawler. A monitor page will open in your browser.
echo [run] If it does not open, visit http://localhost:8765/
echo [run] You can close this window any time; next run resumes automatically.
echo.
node src\main.js
echo.
echo ==================================================
echo   Crawler finished or stopped. Data folder: output\
echo ==================================================
pause
exit /b 0

:fail_node
echo.
echo [error] Could not download Node.js. Check your network, or install Node.js 18+ from https://nodejs.org/ and run again.
pause
exit /b 1

:fail_npm
echo.
echo [error] npm install failed. Check your network and run again.
pause
exit /b 1
