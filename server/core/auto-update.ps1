# เช็ก GitHub ทุก $Interval วินาที ถ้า main มี commit ใหม่ -> pull -> ติดตั้ง dependency -> รีสตาร์ท backend/frontend
# การรีสตาร์ท = ปิด process ที่ฟังพอร์ต แล้วให้ตัวคุม (run-hidden.ps1 หรือลูปในหน้าต่าง Backend/Frontend) เปิดใหม่เอง
param([int]$Interval = 30, [string]$Branch = 'main')

. "$PSScriptRoot\lib.ps1"

# ให้รันได้แค่ตัวเดียว
$mutex = New-Object System.Threading.Mutex($false, 'Global\SPTrackingAutoUpdate')
try { $owned = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $owned = $true }
if (-not $owned) { Write-Host 'Auto-update is already running - exit'; exit }

# safe.directory=* กัน error "dubious ownership" ตอนรันเป็น SYSTEM
function Invoke-Git { & git -c safe.directory=* -C $Root @args }

function Write-Current {
    $c = "$(Invoke-Git log -1 --format='%h  %s  (%cr)')".Trim()
    Write-Log "Now running: $c" Green
    # ชื่อหน้าต่างต้องขึ้นต้นด้วย "Auto Update" (START-Server.bat ใช้เช็กว่าเปิดอยู่แล้วหรือยัง)
    try { $Host.UI.RawUI.WindowTitle = "Auto Update [$("$(Invoke-Git rev-parse --short HEAD)".Trim())]" } catch {}
}

Write-Log "Auto-update started (branch $Branch, every $Interval s, pid $PID)"
Write-Current

while ($true) {
    try {
        Invoke-Git fetch --quiet origin $Branch 2>$null
        if ($LASTEXITCODE -ne 0) { throw "git fetch failed (no internet?)" }

        $local   = "$(Invoke-Git rev-parse HEAD)".Trim()
        $remote  = "$(Invoke-Git rev-parse "origin/$Branch")".Trim()
        $current = "$(Invoke-Git rev-parse --abbrev-ref HEAD)".Trim()

        if ($current -eq $Branch -and $local -and $remote -and $local -ne $remote) {
            $changed = @(Invoke-Git diff --name-only $local $remote)
            Invoke-Git pull --ff-only --autostash --quiet origin $Branch 2>&1 | ForEach-Object { Write-Log "git: $_" }
            $after = "$(Invoke-Git rev-parse HEAD)".Trim()

            if ($after -ne $remote) {
                Write-Log "git pull failed (branch diverged / conflict?) - fix manually" Red
            } else {
                Write-Log ("Updated {0} -> {1} ({2} files)" -f $local.Substring(0,7), $remote.Substring(0,7), $changed.Count)

                # --- frontend ---
                if ($changed -match '^frontend/package(-lock)?\.json$') {
                    Write-Log "package.json changed -> npm install + restart frontend"
                    Stop-Port 5173   # ปิดก่อน กันไฟล์ใน node_modules ถูกล็อก
                    Push-Location (Join-Path $Root 'frontend')
                    & npm.cmd install --no-audit --no-fund 2>&1 | Out-Null
                    Pop-Location
                }

                # build ใหม่หลังโค้ด frontend เปลี่ยน (โหมด production ไม่มี hot reload)
                if ($changed -match '^frontend/') {
                    Write-Log "frontend changed -> rebuild + restart frontend"
                    Stop-Port 5173
                }

                # --- backend ---
                if ($changed -match '^backend/') {
                    if ($changed -match '^backend/requirements\.txt$') {
                        Write-Log "requirements.txt changed -> pip install"
                        & $Py -m pip install -q -r (Join-Path $Root 'backend\requirements.txt') 2>&1 | Out-Null
                    }
                    Write-Log "backend changed -> restarting backend"
                    Stop-Port 8080
                    if (Wait-Backend 45) { Write-Log "Backend restarted OK" }
                    else { Write-Log "Backend restart FAILED - /status not responding (check Backend window)" Red }
                }
                Write-Current
            }
        }
    } catch {
        Write-Log "Error: $_"
    }
    Start-Sleep $Interval
}
