# รันตอนล็อกอิน: ปิดตัวที่รันซ่อนตั้งแต่เปิดเครื่อง แล้วเปิด START-Server.bat ใหม่ให้เห็น terminal

. "$PSScriptRoot\lib.ps1"

# 1. หยุดตัวคุมเบื้องหลัง ไม่ให้มันเปิด process ใหม่
Stop-ScheduledTask -TaskName 'SP Tracking Server' -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -like '*run-hidden.ps1*' -or $_.CommandLine -like '*auto-update.ps1*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# 2. ปิด backend / frontend ที่ค้าง (หน้าต่าง Frontend Watch ก่อน ไม่งั้นมันเปิด watcher ใหม่เอง)
Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" |
    Where-Object { $_.CommandLine -like '*loop-watch.bat*' } |
    ForEach-Object { & taskkill.exe /PID $_.ProcessId /T /F 2>$null | Out-Null }
Stop-Port 8080
Stop-Port 5173
Stop-ProjectProcesses

# 3. เปิดผ่าน explorer = เหมือนดับเบิลคลิกเอง (สิทธิ์ปกติ)
Start-Process explorer.exe -ArgumentList "`"$Srv\START-Server.bat`""
