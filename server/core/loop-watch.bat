@echo off
rem Runs inside the "Frontend Watch" window (started by run-frontend.bat). Restarts "vite build --watch" if it dies,
rem so edits under frontend\src keep rebuilding dist. Closed/replaced by run-frontend.bat and STOP-Server.bat.
cd /d "%~dp0..\..\frontend"
:loop
title Frontend Watch
echo [%date% %time%] Starting auto-rebuild watcher...
node "%~dp0..\..\frontend\node_modules\vite\bin\vite.js" build --watch
echo [%date% %time%] Watcher stopped - restarting in 5s (close this window to stop)
ping -n 6 127.0.0.1 >nul
goto loop
