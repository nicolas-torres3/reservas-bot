@echo off
cd /d "%~dp0"
set "PATH=%~dp0runtime\node-v24.16.0-win-x64;%PATH%"
echo Iniciando el panel de reservas...
node server.js
pause
