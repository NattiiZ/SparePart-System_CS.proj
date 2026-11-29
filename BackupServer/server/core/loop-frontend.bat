@echo off
rem Runs inside the "SP Tracking - Frontend" window. Restarts vite if it dies.
:loop
title Frontend
echo [%date% %time%] Starting frontend...
rem run vite directly (npm overwrites the window title)
node "%~dp0..\..\frontend\node_modules\vite\bin\vite.js"
echo [%date% %time%] Frontend stopped - restarting in 2s (close this window to stop)
ping -n 3 127.0.0.1 >nul
goto loop
