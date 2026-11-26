# เช็ก GitHub ทุก ๆ $Interval วินาที ถ้า main มี commit ใหม่ (merge/push) จะ pull มาให้เอง
# backend (uvicorn --reload) และ frontend (vite) จะรีโหลดตัวเองหลังไฟล์เปลี่ยน
#   รันเอง:  powershell -ExecutionPolicy Bypass -File auto-update.ps1
param([int]$Interval = 30, [string]$Branch = 'main')

$Root = $PSScriptRoot
$Log  = Join-Path $Root 'auto-update.log'
$Py   = Join-Path $Root 'backend\venv\Scripts\python.exe'

function Write-Log($msg) {
    $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
    Write-Host $line
    Add-Content -Path $Log -Value $line -Encoding utf8
}

# safe.directory=* กัน error "dubious ownership" ตอนรันเป็น SYSTEM
function Invoke-Git { & git -c safe.directory=* -C $Root @args }

Write-Log "Auto-update started (branch $Branch, every $Interval s)"

while ($true) {
    try {
        Invoke-Git fetch --quiet origin $Branch 2>$null
        $local   = (Invoke-Git rev-parse HEAD).Trim()
        $remote  = (Invoke-Git rev-parse "origin/$Branch").Trim()
        $current = (Invoke-Git rev-parse --abbrev-ref HEAD).Trim()

        if ($LASTEXITCODE -eq 0 -and $local -ne $remote -and $current -eq $Branch) {
            if (Invoke-Git status --porcelain --untracked-files=no) {
                Write-Log "New commits on origin/$Branch but there are local changes - skipped pull"
            } else {
                $changed = Invoke-Git diff --name-only $local $remote
                Invoke-Git pull --ff-only --quiet origin $Branch
                if ($LASTEXITCODE -ne 0) {
                    Write-Log "git pull failed (branch diverged?) - fix manually"
                } else {
                    Write-Log ("Updated {0} -> {1}" -f $local.Substring(0,7), $remote.Substring(0,7))

                    if ($changed -match '^frontend/package(-lock)?\.json$') {
                        Write-Log "package.json changed -> npm install"
                        Push-Location (Join-Path $Root 'frontend')
                        & npm.cmd install --no-audit --no-fund | Out-Null
                        Pop-Location
                    }
                    if ($changed -match '^backend/requirements\.txt$') {
                        Write-Log "requirements.txt changed -> pip install"
                        & $Py -m pip install -q -r (Join-Path $Root 'backend\requirements.txt') | Out-Null
                    }
                }
            }
        }
    } catch {
        Write-Log "Error: $_"
    }
    Start-Sleep $Interval
}
