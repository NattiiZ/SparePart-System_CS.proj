# รันตอนล็อกอิน: ปิดตัวที่รันซ่อนตั้งแต่เปิดเครื่อง แล้วเปิด START-Server.bat ใหม่ให้เห็น terminal

. "$PSScriptRoot\lib.ps1"

# 1. หยุดตัวคุมเบื้องหลัง ไม่ให้มันเปิด process ใหม่
Stop-ScheduledTask -TaskName 'SP Tracking Server' -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -like '*run-hidden.ps1*' -or $_.CommandLine -like '*auto-update.ps1*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# 2. ปิด backend / frontend ที่ค้าง
Stop-Port 8080
Stop-Port 5173
Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='node.exe'" |
    Where-Object { $_.CommandLine -like "*$Root*" -or $_.ExecutablePath -like "$Root*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# 3. เปิดผ่าน explorer = เหมือนดับเบิลคลิกเอง (สิทธิ์ปกติ)
Start-Process explorer.exe -ArgumentList "`"$PSScriptRoot\START-Server.bat`""
