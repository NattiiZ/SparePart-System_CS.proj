# ติดตั้งโหมด server: รันซ่อนตอนเปิดเครื่อง (SYSTEM) + สลับเป็นหน้าต่างตอนล็อกอิน (ต้อง Administrator)
#   ติดตั้ง:  powershell -ExecutionPolicy Bypass -File server\install\install-autostart.ps1
#   ถอนออก:   powershell -ExecutionPolicy Bypass -File server\install\install-autostart.ps1 -Uninstall
param([switch]$Uninstall)

$CoreDir       = (Resolve-Path (Join-Path $PSScriptRoot '..\core')).Path
$TaskName      = 'SP Tracking Server'
$LogonTaskName = 'SP Tracking Dev On Logon'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')
if (-not $isAdmin) {
    $argList = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    if ($Uninstall) { $argList += ' -Uninstall' }
    Start-Process powershell -Verb RunAs -ArgumentList $argList
    exit
}

Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName $LogonTaskName -Confirm:$false -ErrorAction SilentlyContinue
if ($Uninstall) { Write-Host "Removed tasks"; Start-Sleep 3; exit }

$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

function New-PsAction($file) {
    New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$(Join-Path $CoreDir $file)`"" `
        -WorkingDirectory $CoreDir
}

# 1. เปิดเครื่อง -> รันซ่อน
Register-ScheduledTask -TaskName $TaskName -Action (New-PsAction 'run-hidden.ps1') `
    -Trigger (New-ScheduledTaskTrigger -AtStartup) `
    -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest) `
    -Settings $settings -Force | Out-Null

# 2. ล็อกอิน -> ปิดตัวซ่อน เปิดแบบมีหน้าต่าง
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
Register-ScheduledTask -TaskName $LogonTaskName -Action (New-PsAction 'switch-to-visible.ps1') `
    -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $me) `
    -Principal (New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Highest) `
    -Settings $settings -Force | Out-Null

Write-Host "Installed tasks '$TaskName' and '$LogonTaskName'"
Start-Sleep 3
