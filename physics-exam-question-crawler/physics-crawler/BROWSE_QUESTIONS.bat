@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Physics Question Browser
set "NODE_DIR=%~dp0runtime\node"
if exist "%NODE_DIR%\node.exe" set "PATH=%NODE_DIR%;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto no_node
if not exist "node_modules\katex\package.json" goto no_deps
if not exist "output\all_questions.jsonl" goto no_data
echo Opening the question browser (KaTeX rendered, with images) ...
node src\main.js --browse
pause
exit /b 0

:no_node
echo Node.js not found. Please run START_CRAWLER.bat first.
pause
exit /b 1

:no_deps
echo Dependencies missing. Please run START_CRAWLER.bat first.
pause
exit /b 1

:no_data
echo No data yet (output\all_questions.jsonl). Please run START_CRAWLER.bat first.
pause
exit /b 1
