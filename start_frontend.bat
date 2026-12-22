@echo off
cd /d "%~dp0frontend"
echo DepGuard UI starting on http://localhost:5173
call npm run dev
pause
