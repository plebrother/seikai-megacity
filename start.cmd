@echo off
chcp 65001 >nul
cd /d "%~dp0"
title SEIKAI
where node >nul 2>nul || (echo Node.js was not found. Install it from nodejs.org, then start again. & pause & exit /b 1)
node tools\serve.mjs 8660 --open
pause
