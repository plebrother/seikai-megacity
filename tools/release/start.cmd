@echo off
chcp 65001 >nul
cd /d "%~dp0"
title SEIKAI
if not exist runtime\node.exe goto zip
if not exist app\index.html goto zip
cd app
..\runtime\node.exe tools\serve.mjs 8660 --open
pause
exit /b

:zip
echo.
echo   请先把压缩包完整解压，再双击解压出来的文件夹里的 start.cmd
echo   Unpack the whole zip file first, then double-click start.cmd in the new folder
echo.
pause
