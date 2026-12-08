@echo off
setlocal
title SP System - Local
rem Local dev launcher: backend + frontend only (no Cloudflare Tunnel, no auto-update).
rem Uses its own ports (backend 8000, frontend 3000) so it can run next to server mode (8080 / 5173) on the same machine.
rem Server mode lives in server\ (see server\install\install-autostart.ps1).

set "ROOT=%~dp0"
set "PY=%ROOT%backend\.venv\Scripts\python.exe"

set "BACKEND_PORT=8000"
set "FRONTEND_PORT=3000"
rem read by frontend\vite.config.js (port + /api proxy target) and the backend (set-password links); inherited by the windows below
set "SP_BACKEND_PORT=%BACKEND_PORT%"
set "SP_FRONTEND_PORT=%FRONTEND_PORT%"
set "FRONTEND_URL=http://localhost:%FRONTEND_PORT%"

if not exist "%PY%" (
    echo [ERROR] Backend venv not found: "%PY%"
    echo Create it: cd backend ^&^& python -m venv .venv ^&^& .venv\Scripts\pip install -r requirements.txt
    pause
    exit /b 1
)

if not exist "%ROOT%frontend\node_modules" (
    echo [ERROR] Frontend packages not found. Run "npm install" in the frontend folder first.
    pause
    exit /b 1
)

rem ===== 1. Backend =====
call :backend_ready
if not errorlevel 1 (
    echo [OK] Backend is already running.
    goto frontend
)

echo Starting backend...
start "Local Backend" /d "%ROOT%backend" cmd /k "title Local Backend & "%PY%" -m uvicorn app.main:app --reload --host 127.0.0.1 --port %BACKEND_PORT%"

set /a TRIES=0
:wait_backend
call :backend_ready
if not errorlevel 1 goto frontend
set /a TRIES+=1
if %TRIES% geq 30 (
    echo [ERROR] Backend did not start. Check the Local Backend window for details.
    pause
    exit /b 1
)
ping -n 2 127.0.0.1 >nul
goto wait_backend

rem ===== 2. Frontend =====
:frontend
echo [OK] Backend ready on http://127.0.0.1:%BACKEND_PORT%
curl.exe -s -o nul -m 2 http://localhost:%FRONTEND_PORT%/
if not errorlevel 1 (
    echo [OK] Frontend is already running.
    goto done
)

echo Starting frontend...
rem run vite directly with node (npm overwrites the window title)
start "Local Frontend" /d "%ROOT%frontend" cmd /k "title Local Frontend & node "%ROOT%frontend\node_modules\vite\bin\vite.js""

set /a TRIES=0
:wait_frontend
curl.exe -s -o nul -m 2 http://localhost:%FRONTEND_PORT%/
if not errorlevel 1 goto done
set /a TRIES+=1
if %TRIES% geq 30 (
    echo [ERROR] Frontend did not start. Check the Local Frontend window for details.
    pause
    exit /b 1
)
ping -n 2 127.0.0.1 >nul
goto wait_frontend

:done
echo [OK] Frontend ready on http://localhost:%FRONTEND_PORT%
echo.
echo   Local : http://localhost:%FRONTEND_PORT%
echo.
start "" http://localhost:%FRONTEND_PORT%
exit /b 0

:backend_ready
curl.exe -s -f -o nul -m 2 http://127.0.0.1:%BACKEND_PORT%/status
exit /b %errorlevel%
