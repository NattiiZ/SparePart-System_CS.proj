@echo off
rem Runs inside the "SP Tracking - Frontend" window. Restarts vite if it dies.
:loop
title Frontend
echo [%date% %time%] Starting frontend...
rem build + watch (auto-rebuild) + serve production bundle (falls back to dev server if build fails)
call "%~dp0run-frontend.bat"
echo [%date% %time%] Frontend stopped - restarting in 2s (close this window to stop)
ping -n 3 127.0.0.1 >nul
goto loop
