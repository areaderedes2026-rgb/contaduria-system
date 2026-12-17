@echo off
setlocal
cd /d "%~dp0"
call "%~dp0configurar-acceso-cliente.bat" %*
exit /b %ERRORLEVEL%
