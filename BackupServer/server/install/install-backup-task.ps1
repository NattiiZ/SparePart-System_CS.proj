# Register a Windows scheduled task that runs backup-db.ps1 every time you log on (after boot)
$script = Join-Path $PSScriptRoot '..\backup\backup-db.ps1'
$action  = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$trigger.Delay = 'PT1M'
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName 'SP_Tracking DB Backup' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Registered task 'SP_Tracking DB Backup'. Remove with: Unregister-ScheduledTask -TaskName 'SP_Tracking DB Backup'"
