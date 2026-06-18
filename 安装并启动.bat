@echo off
chcp 65001 >nul 2>&1
title ChangeSage Setup
cd /d "C:\Users\234\Desktop\ChangeSage\backend"

echo.
echo   ========================================
echo     ChangeSage - AI Web Monitor
echo   ========================================
echo.

echo [1] Checking Python...
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [X] Python not found!
    pause
    exit /b 1
)
echo [OK] Python found

echo [2] Setting up virtual environment...
if not exist "venv" (
    python -m venv venv
    echo [OK] venv created
) else (
    echo [OK] venv already exists
)

call venv\Scripts\activate.bat

echo [3] Installing packages...
pip install fastapi uvicorn sqlalchemy pyjwt bcrypt httpx apscheduler stripe python-multipart beautifulsoup4 python-dotenv --quiet
echo [OK] Packages installed

echo.
echo [4] Starting server...
echo ========================================
echo   Backend: http://localhost:8000
echo   Health:  http://localhost:8000/api/auth/health
echo   Press Ctrl+C to stop
echo ========================================
echo.

python -m uvicorn main:app --port 8000

pause
