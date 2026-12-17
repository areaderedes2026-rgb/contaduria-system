@echo off
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0fijar-hosts-servidor.ps1"
echo.
echo Luego abra Chrome en: https://contaduria.local:3000
echo.
pause
