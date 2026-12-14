@echo off
setlocal
title SP System - DB Tunnel
rem Opens an SSH tunnel: localhost:%DB_TUNNEL_LOCAL_PORT% (this PC) -> PostgreSQL on the VPS (localhost:5432 there).
rem Settings are read from backend\.env (git-ignored, so the server address is not committed):
rem     DB_TUNNEL_SSH=deploy@<vps-ip>
rem     DB_TUNNEL_LOCAL_PORT=5433            (optional, default 5433)
rem Then point DATABASE_URL at localhost:<that port>. Keep this window open while you work; closing it ends the tunnel.

set "ROOT=%~dp0"
set "ENVFILE=%ROOT%backend\.env"
set "DB_TUNNEL_SSH="
set "DB_TUNNEL_LOCAL_PORT=5433"

if exist "%ENVFILE%" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%ENVFILE%") do (
        if /i "%%A"=="DB_TUNNEL_SSH" set "DB_TUNNEL_SSH=%%B"
        if /i "%%A"=="DB_TUNNEL_LOCAL_PORT" set "DB_TUNNEL_LOCAL_PORT=%%B"
    )
)

if "%DB_TUNNEL_SSH%"=="" (
    echo [ERROR] DB_TUNNEL_SSH is not set in backend\.env
    echo Add a line like:  DB_TUNNEL_SSH=deploy@^<vps-ip^>
    pause
    exit /b 1
)

where ssh >nul 2>&1
if errorlevel 1 (
    echo [ERROR] ssh.exe not found. Enable "OpenSSH Client" in Windows Optional Features.
    pause
    exit /b 1
)

powershell -NoProfile -Command "if (Test-NetConnection 127.0.0.1 -Port %DB_TUNNEL_LOCAL_PORT% -InformationLevel Quiet -WarningAction SilentlyContinue) { exit 0 } else { exit 1 }"
if not errorlevel 1 (
    echo [OK] Port %DB_TUNNEL_LOCAL_PORT% is already in use - the tunnel is probably open already.
    ping -n 4 127.0.0.1 >nul
    exit /b 0
)

:connect
echo Opening tunnel  localhost:%DB_TUNNEL_LOCAL_PORT%  -^>  %DB_TUNNEL_SSH%  (PostgreSQL 5432)
echo Keep this window open. Press Ctrl+C to close the tunnel.
ssh -N -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes -L %DB_TUNNEL_LOCAL_PORT%:localhost:5432 %DB_TUNNEL_SSH%
echo.
echo [WARN] Tunnel closed. Reconnecting in 5 seconds... (close this window to stop)
ping -n 6 127.0.0.1 >nul
goto connect
