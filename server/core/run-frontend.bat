@echo off
rem Production frontend with auto-rebuild:
rem   1) build once, 2) "vite build --watch" rebuilds dist on every save,
rem   3) "vite preview" serves dist (same port/proxy as dev). Refresh the page to see edits.
rem Bundled files load much faster through Cloudflare Tunnel than the dev server's hundreds of modules.
rem If the first build fails, fall back to the dev server so the site stays up.
cd /d "%~dp0..\..\frontend"
set "VITE=%~dp0..\..\frontend\node_modules\vite\bin\vite.js"

echo [%date% %time%] Building frontend...
node "%VITE%" build
if errorlevel 1 (
    echo [%date% %time%] Build FAILED - falling back to dev server
    node "%VITE%"
    exit /b
)

rem stop any watcher left over from a previous run, then start a fresh one in the background
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*vite.js*build*--watch*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo [%date% %time%] Starting auto-rebuild watcher...
start "Frontend Watch" /min node "%VITE%" build --watch

node "%VITE%" preview
