# ฟังก์ชันที่ใช้ร่วมกันของโหมด server (dot-source:  . "$PSScriptRoot\lib.ps1")

$Srv     = Split-Path $PSScriptRoot -Parent
$Root    = Split-Path $Srv -Parent
$Py      = Join-Path $Root 'backend\.venv\Scripts\python.exe'
$Node    = 'C:\Program Files\nodejs\node.exe'
$Vite    = Join-Path $Root 'frontend\node_modules\vite\bin\vite.js'
function Write-Log($msg, $Color = 'Gray') {
    Write-Host ("[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg) -ForegroundColor $Color
}

function Test-Backend {
    try { $null = Invoke-WebRequest 'http://127.0.0.1:8080/status' -UseBasicParsing -TimeoutSec 2; $true }
    catch { $false }
}

function Wait-Backend([int]$Seconds = 30) {
    for ($i = 0; $i -lt $Seconds; $i++) { if (Test-Backend) { return $true }; Start-Sleep 1 }
    $false
}

# ปิด process ที่ฟังพอร์ตนั้น + ตัวแม่ (venv python.exe เป็นแค่ launcher ที่ spawn python จริงอีกที)
function Stop-Port([int]$Port) {
    $pids = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
              Select-Object -ExpandProperty OwningProcess -Unique)
    foreach ($p in $pids) {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$p" -ErrorAction SilentlyContinue
        Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
        if ($proc -and $proc.ParentProcessId) {
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)" -ErrorAction SilentlyContinue
            if ($parent -and $parent.Name -in 'python.exe', 'node.exe') {
                Stop-Process -Id $parent.ProcessId -Force -ErrorAction SilentlyContinue
            }
        }
    }
    for ($i = 0; $i -lt 15; $i++) {
        if (-not (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)) { return }
        Start-Sleep 1
    }
}

# ไม่ใช้ --reload: ให้ auto-update เป็นคนสั่งรีสตาร์ทเองหลัง pull
function Start-BackendHidden {
    Start-Process $Py -ArgumentList '-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8080' `
        -WorkingDirectory (Join-Path $Root 'backend') -WindowStyle Hidden -PassThru
}

function Start-FrontendHidden {
    Start-Process cmd.exe -ArgumentList '/c',"`"$PSScriptRoot\run-frontend.bat`"" `
        -WorkingDirectory (Join-Path $Root 'frontend') -WindowStyle Hidden -PassThru
}
