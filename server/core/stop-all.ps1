# ปิดทุกอย่างของ SP System ทีเดียว: หน้าต่าง Backend / Frontend / Auto Update + ตัวรันซ่อน (SYSTEM)
# Cloudflared เป็น service ปล่อยไว้ได้ (ไม่มี backend ก็แค่ตอบ 502)
param([switch]$Elevated)

. "$PSScriptRoot\lib.ps1"

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')

function Stop-Tree([int]$ProcId) {
    if ($ProcId -eq $PID) { return }
    & taskkill.exe /PID $ProcId /T /F 2>$null | Out-Null
}

# 1. ตัวคุมเบื้องหลังก่อน ไม่งั้นมันเปิด process ใหม่กลับมา
if ($isAdmin) { Stop-ScheduledTask -TaskName 'SP Tracking Server' -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -like '*run-hidden.ps1*' -or $_.CommandLine -like '*auto-update.ps1*' } |
    ForEach-Object { Stop-Tree $_.ProcessId }

# 2. หน้าต่าง cmd ที่วน loop (โหมด server) - ไม่แตะหน้าต่างของ START-Local.bat (พอร์ต 8000 / 3000)
Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" |
    Where-Object { $_.CommandLine -match 'loop-backend\.bat|loop-frontend\.bat|run-frontend\.bat|loop-watch\.bat' } |
    ForEach-Object { Stop-Tree $_.ProcessId }

# 3. เก็บตกตัวที่ยังค้าง
Stop-Port 8080
Stop-Port 5173
Stop-ProjectProcesses

$busy = @(8080, 5173 | Where-Object { Get-NetTCPConnection -LocalPort $_ -State Listen -ErrorAction SilentlyContinue })
if ($busy.Count -and -not $isAdmin -and -not $Elevated) {
    # น่าจะเป็นตัวที่รันซ่อนเป็น SYSTEM -> ต้องใช้สิทธิ์ admin
    Write-Log "Port $($busy -join ', ') still in use - asking for admin to stop the hidden server..." Yellow
    Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"`"$PSCommandPath`"",'-Elevated'
    $busy = @(8080, 5173 | Where-Object { Get-NetTCPConnection -LocalPort $_ -State Listen -ErrorAction SilentlyContinue })
}

if ($busy.Count) { Write-Log "[WARN] Port $($busy -join ', ') is still in use." Red; exit 1 }
Write-Log '[OK] SP System stopped (backend, frontend, auto-update).' Green
