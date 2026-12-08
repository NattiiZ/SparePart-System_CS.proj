@echo off
title SP System - Stop Local
rem Close only the windows opened by START-Local.bat (and anything still holding ports 8000 / 3000).
rem Server mode (8080 / 5173) is left running - it has its own stopper: server\STOP-Server.bat
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "Get-CimInstance Win32_Process -Filter \"Name='cmd.exe'\" | Where-Object { $_.CommandLine -match 'title Local (Backend|Frontend)' } | ForEach-Object { taskkill.exe /PID $_.ProcessId /T /F | Out-Null };" ^
  "foreach ($port in 8000, 3000) { Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { taskkill.exe /PID $_.OwningProcess /T /F | Out-Null } };" ^
  "Write-Host '[OK] Local backend and frontend stopped.' -ForegroundColor Green"
ping -n 3 127.0.0.1 >nul
