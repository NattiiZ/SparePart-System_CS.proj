@echo off
setlocal
title SP Tracking - Launcher

set "ROOT=%~dp0"
set "PY=%ROOT%backend\venv\Scripts\python.exe"
set "PUBLIC_URL=https://sp-tracking.natt-server.online"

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

rem ===== 1. Backend (port 8080) =====
call :backend_ready
if not errorlevel 1 (
    echo [OK] Backend is already running.
    goto frontend
)

echo Starting backend...
start "SP Tracking - Backend" /d "%ROOT%backend" cmd /k ""%PY%" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8080"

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

rem ===== 2. Frontend (port 5173, proxies /api to backend) =====
:frontend
echo [OK] Backend ready on http://127.0.0.1:8080
curl.exe -s -o nul -m 2 http://localhost:5173/
if not errorlevel 1 (
    echo [OK] Frontend is already running.
    goto tunnel
)

echo Starting frontend...
start "SP Tracking - Frontend" /d "%ROOT%frontend" cmd /k "npm run dev"

set /a TRIES=0
:wait_frontend
curl.exe -s -o nul -m 2 http://localhost:5173/
if not errorlevel 1 goto tunnel
set /a TRIES+=1
if %TRIES% geq 30 (
    echo [ERROR] Frontend did not start. Check the Frontend window for details.
    pause
    exit /b 1
)
ping -n 2 127.0.0.1 >nul
goto wait_frontend

rem ===== 3. Cloudflare Tunnel (Windows service "Cloudflared") =====
:tunnel
echo [OK] Frontend ready on http://localhost:5173
sc query Cloudflared | find "RUNNING" >nul
if not errorlevel 1 (
    echo [OK] Cloudflare Tunnel is running.
    goto done
)

echo Starting Cloudflare Tunnel service (needs admin)...
powershell -NoProfile -Command "Start-Process sc.exe -ArgumentList 'start','Cloudflared' -Verb RunAs -WindowStyle Hidden -Wait"
ping -n 4 127.0.0.1 >nul
sc query Cloudflared | find "RUNNING" >nul
if errorlevel 1 (
    echo [WARN] Cloudflare Tunnel is not running. Only local access will work.
) else (
    echo [OK] Cloudflare Tunnel is running.
)

:done
rem ===== 4. Auto-update: pull main from GitHub when it changes =====
tasklist /v /fi "WINDOWTITLE eq SP Tracking - Auto Update*" | find "powershell" >nul
if errorlevel 1 start "SP Tracking - Auto Update" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%auto-update.ps1"
echo [OK] Auto-update is watching origin/main.

echo.
echo   Local : http://localhost:5173
echo   Public: %PUBLIC_URL%
echo.
exit /b 0

:backend_ready
curl.exe -s -f -o nul -m 2 http://127.0.0.1:8080/status
exit /b %errorlevel%
