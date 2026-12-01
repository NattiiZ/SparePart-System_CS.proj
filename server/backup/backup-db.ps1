# Auto backup PostgreSQL -> Desktop\BackupServer\database\backup as plain .sql (keeps latest $Keep files)
# Restore: create/open database sp_tracking, paste the whole file into the query editor and run (drops & recreates tables)
param([int]$Keep = 30)
$ErrorActionPreference = 'Stop'
$root    = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$outDir  = Join-Path ([Environment]::GetFolderPath('Desktop')) 'BackupServer\database\backup'
$log     = Join-Path $outDir 'backup.log'
New-Item -ItemType Directory -Force $outDir | Out-Null
function Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m" | Add-Content -Encoding utf8 $log }

try {
    # Read DATABASE_URL from backend\.env
    $line = Get-Content (Join-Path $root 'backend\.env') | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
    if (-not $line) { throw 'DATABASE_URL not found in backend\.env' }
    $url = ($line -split '=', 2)[1].Trim().Trim('"')
    if ($url -notmatch '^[^:]+://([^:]+):([^@]*)@([^:/]+):?(\d*)/(.+)$') { throw "Cannot parse DATABASE_URL" }
    $user, $pass, $dbHost, $port, $db = $Matches[1], $Matches[2], $Matches[3], $Matches[4], $Matches[5]
    if (-not $port) { $port = '5432' }

    $pgDump = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe' | Sort-Object FullName -Descending | Select-Object -First 1 -Expand FullName
    $pgIsReady = Join-Path (Split-Path $pgDump) 'pg_isready.exe'

    # Wait up to ~3 minutes for PostgreSQL to come up after boot
    for ($i = 0; $i -lt 36; $i++) {
        & $pgIsReady -h $dbHost -p $port | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 5
    }

    $file = Join-Path $outDir ("{0}_{1}.sql" -f $db, (Get-Date -Format 'yyyyMMdd_HHmmss'))
    $env:PGPASSWORD = $pass
    & $pgDump -h $dbHost -p $port -U $user -F p -E UTF8 --no-owner --no-privileges --clean --if-exists --column-inserts -f $file $db
    if ($LASTEXITCODE -ne 0) { throw "pg_dump exit code $LASTEXITCODE" }
    # Strip psql-only meta commands (\restrict etc.) so the file can be pasted into any query editor
    $sql = [IO.File]::ReadAllLines($file) | Where-Object { $_ -notmatch '^\\' }
    [IO.File]::WriteAllLines($file, $sql, (New-Object Text.UTF8Encoding $false))
    Log "OK  $file ($([math]::Round((Get-Item $file).Length/1KB)) KB)"

    Get-ChildItem $outDir -Filter "$db*.sql" | Sort-Object LastWriteTime -Descending | Select-Object -Skip $Keep | Remove-Item -Force
}
catch { Log "FAIL  $_"; exit 1 }
finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
