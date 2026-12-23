@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Install Node.js LTS from https://nodejs.org first, then run this again. & pause & exit /b 1)
call npm install || (pause & exit /b 1)
call npm run dist:win || (pause & exit /b 1)
explorer dist
