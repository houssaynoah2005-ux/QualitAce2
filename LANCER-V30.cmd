@echo off
cd /d "%~dp0"
where npm >nul 2>&1 || (echo Installez Node.js LTS puis relancez ce fichier. & pause & exit /b 1)
if not exist node_modules\electron\dist\electron.exe call npm install
if errorlevel 1 (pause & exit /b 1)
call npm start
pause
