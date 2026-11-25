@echo off
setlocal
title Excel Manager - Launcher

set "ROOT=%~dp0"
set "PY=%ROOT%backend\venv\Scripts\python.exe"

if not exist "%PY%" (
    echo [ERROR] Backend venv not found: "%PY%"
    pause
    exit /b 1
)

if not exist "%ROOT%frontend\node_modules" (
    echo [ERROR] Frontend packages not found. Run "npm install" in the frontend folder first.
    pause
    exit /b 1
)

rem --- Backend (port 8080) ---
call :backend_ready
if not errorlevel 1 (
    echo Backend is already running.
    goto frontend
)

echo Starting backend...
start "Excel Manager - Backend" /d "%ROOT%backend" cmd /k ""%PY%" -m uvicorn app.main:app --reload --port 8080"

set /a TRIES=0
:wait_backend
call :backend_ready
if not errorlevel 1 goto frontend
set /a TRIES+=1
if %TRIES% geq 30 (
    echo [ERROR] Backend did not start. Check the Backend window for details.
    pause
    exit /b 1
)
ping -n 2 127.0.0.1 >nul
goto wait_backend

rem --- Frontend (port 5173 only: backend CORS allows just this port) ---
:frontend
curl.exe -s -o nul -m 2 http://localhost:5173/
if not errorlevel 1 (
    echo Frontend is already running.
    start "" http://localhost:5173/
    exit /b 0
)

echo Starting frontend...
start "Excel Manager - Frontend" /d "%ROOT%frontend" cmd /k "npm run dev -- --port 5173 --strictPort --open"
exit /b 0

:backend_ready
curl.exe -s -f -o nul -m 2 http://127.0.0.1:8080/health
exit /b %errorlevel%
