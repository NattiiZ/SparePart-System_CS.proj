# โหมด server แบบซ่อน (Task Scheduler รันเป็น SYSTEM ตอนเปิดเครื่อง ยังไม่ต้องล็อกอิน)
# เปิด backend + frontend + auto-update และคอยเปิดใหม่ถ้าตัวไหนดับ

. "$PSScriptRoot\lib.ps1"

try { if ((Get-Service Cloudflared).Status -ne 'Running') { Start-Service Cloudflared } } catch {}

Start-Process powershell.exe -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"`"$PSScriptRoot\auto-update.ps1`"" -WindowStyle Hidden

$backend  = Start-BackendHidden
$frontend = Start-FrontendHidden

while ($true) {
    Start-Sleep 3
    if ($backend.HasExited)  { $backend  = Start-BackendHidden }
    if ($frontend.HasExited) { $frontend = Start-FrontendHidden }
}
