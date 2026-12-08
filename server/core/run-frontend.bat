@echo off
rem Production frontend with auto-rebuild:
rem   1) build once, 2) "vite build --watch" rebuilds dist on every save,
rem   3) "vite preview" serves dist (same port/proxy as dev). Refresh the page to see edits.
rem Bundled files load much faster through Cloudflare Tunnel than the dev server's hundreds of modules.
rem If the first build fails, fall back to the dev server so the site stays up.
cd /d "%~dp0..\..\frontend"
set "VITE=%~dp0..\..\frontend\node_modules\vite\bin\vite.js"
rem server ports, read by vite.config.js (START-Local.bat uses 3000 -> 8000 instead)
set "SP_FRONTEND_PORT=5173"
set "SP_BACKEND_PORT=8080"

rem free port 5173 first; if something we can't kill (e.g. the hidden SYSTEM server from Task Scheduler) still holds it,
rem exit with code 2 so loop-frontend.bat waits instead of rebuilding/restarting every 2s
powershell -NoProfile -Command "$p = @(Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 0 }); foreach ($i in $p) { Stop-Process -Id $i -Force -ErrorAction SilentlyContinue }; for ($n = 0; $n -lt 5; $n++) { if (-not (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)) { exit 0 }; Start-Sleep 1 }; exit 2"
if errorlevel 2 (
    echo [%date% %time%] [!] Port 5173 is held by a process this window cannot stop ^(Access denied^).
    echo     Most likely the hidden server ^(Task Scheduler "SP Tracking Server", runs as SYSTEM^) is still running.
    echo     Fix: run server\core\switch-to-visible.ps1 as Administrator, or just close this window - the hidden one is serving the site.
    exit /b 2
)

echo [%date% %time%] Building frontend...
node "%VITE%" build
if errorlevel 1 (
    echo [%date% %time%] Build FAILED - falling back to dev server
    node "%VITE%"
    exit /b
)

rem stop any watcher left over from a previous run (its loop window first, or it would start the watcher again),
rem then open a fresh "Frontend Watch" window that restarts the watcher by itself if it dies
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='cmd.exe'\" | Where-Object { $_.CommandLine -like '*loop-watch.bat*' } | ForEach-Object { taskkill.exe /PID $_.ProcessId /T /F 2>$null | Out-Null }; Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*vite.js*build*--watch*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo [%date% %time%] Starting auto-rebuild watcher...
start "Frontend Watch" /min cmd /c call "%~dp0loop-watch.bat"

node "%VITE%" preview --strictPort
