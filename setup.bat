@echo off
echo === DepGuard one-time setup ===
cd /d "%~dp0backend"
python -m venv .venv
call .venv\Scripts\activate.bat
pip install -r requirements.txt
cd /d "%~dp0frontend"
call npm install
echo.
echo Setup finished. Now run start_backend.bat and start_frontend.bat (two separate windows).
pause
