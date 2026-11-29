@echo off
rem Runs inside the "SP Tracking - Backend" window. No --reload: auto-update restarts it after a pull.
:loop
title Backend
echo [%date% %time%] Starting backend...
"%~dp0..\..\backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8080
echo [%date% %time%] Backend stopped - restarting in 2s (close this window to stop)
ping -n 3 127.0.0.1 >nul
goto loop
