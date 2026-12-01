@echo off
rem Runs inside the "SP Tracking - Frontend" window. Restarts vite if it dies.
:loop
title Frontend
echo [%date% %time%] Starting frontend...
rem build + watch (auto-rebuild) + serve production bundle (falls back to dev server if build fails)
call "%~dp0run-frontend.bat"
if errorlevel 2 if not errorlevel 3 (
    echo [%date% %time%] Port 5173 busy - retrying in 30s ^(close this window to stop^)
    ping -n 31 127.0.0.1 >nul
    goto loop
)
echo [%date% %time%] Frontend stopped - restarting in 2s (close this window to stop)
ping -n 3 127.0.0.1 >nul
goto loop
