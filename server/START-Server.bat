@echo off
setlocal
title SP Tracking - Server
rem Server mode with visible windows (opened automatically at logon, or double-click).
rem Backend/Frontend windows loop forever: if the process dies (e.g. auto-update restarts it) it starts again.

set "SRV=%~dp0"
set "ROOT=%~dp0..\"
set "PY=%ROOT%backend\.venv\Scripts\python.exe"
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

curl.exe -s -f -o nul -m 2 http://127.0.0.1:8080/status
if errorlevel 1 (
    echo Starting backend...
    start "Backend" /d "%ROOT%backend" cmd /k call "%SRV%core\loop-backend.bat"
) else echo [OK] Backend is already running.

curl.exe -s -o nul -m 2 http://localhost:5173/
if errorlevel 1 (
    echo Starting frontend...
    start "Frontend" /d "%ROOT%frontend" cmd /k call "%SRV%core\loop-frontend.bat"
) else echo [OK] Frontend is already running.

sc query Cloudflared | find "RUNNING" >nul
if errorlevel 1 (
    echo Starting Cloudflare Tunnel service ^(needs admin^)...
    powershell -NoProfile -Command "Start-Process sc.exe -ArgumentList 'start','Cloudflared' -Verb RunAs -WindowStyle Hidden -Wait"
)
sc query Cloudflared | find "RUNNING" >nul
if errorlevel 1 (echo [WARN] Cloudflare Tunnel is not running. Only local access will work.) else echo [OK] Cloudflare Tunnel is running.

tasklist /v /fi "WINDOWTITLE eq Auto Update*" | find "powershell" >nul
if errorlevel 1 start "Auto Update" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%SRV%core\auto-update.ps1"
echo [OK] Auto-update is watching origin/main (pull + restart backend).

echo.
echo   Local : http://localhost:5173
echo   Public: %PUBLIC_URL%
echo.
exit /b 0
