@echo off
setlocal EnableDelayedExpansion

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
set "BACKEND_DIR=%ROOT_DIR%\backend"
set "FRONTEND_DIR=%ROOT_DIR%\frontend"
set "VENV_DIR=%BACKEND_DIR%\.venv"

if not exist "%VENV_DIR%" (
    echo [QA Triage] Creating Python virtual environment...
    python -m venv "%VENV_DIR%"
)

call "%VENV_DIR%\Scripts\activate.bat"

echo [QA Triage] Installing/verifying backend dependencies...
pip install --quiet --upgrade pip
pip install --quiet -r "%BACKEND_DIR%\requirements.txt"

if "%GEMINI_API_KEY%"=="" (
    echo [QA Triage] WARNING: GEMINI_API_KEY is not set. /docs and /inspect will work, but /triage requires GEMINI_API_KEY.
)

echo [QA Triage] Starting FastAPI backend on http://localhost:8000 (Swagger: http://localhost:8000/docs)
start "QA Triage Backend" cmd /k "cd /d "%BACKEND_DIR%" && call "%VENV_DIR%\Scripts\activate.bat" && uvicorn main:app --host 127.0.0.1 --port 8000 --reload"

if exist "%FRONTEND_DIR%\package.json" (
    echo [QA Triage] Starting Vite frontend on http://localhost:5173
    start "QA Triage Frontend" cmd /k "cd /d "%FRONTEND_DIR%" && npm run dev"
) else (
    echo [QA Triage] frontend\package.json not found yet - running backend only.
)

endlocal