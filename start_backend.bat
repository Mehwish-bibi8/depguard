@echo off
cd /d "%~dp0backend"
call .venv\Scripts\activate.bat
echo DepGuard API starting on http://localhost:8000  (docs: http://localhost:8000/docs)
python -m uvicorn app.main:app --port 8000
pause
