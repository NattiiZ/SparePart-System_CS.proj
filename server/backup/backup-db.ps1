# Auto backup -> Desktop\BackupServer\database\
#   db-backups\<db>_data_<stamp>.sql   PostgreSQL DATA ONLY (keeps latest $Keep files)
#   uploads\                           mirror of the uploads\ folder (uploaded Excel files)
#   backup.log                         result of every run
#   Restore uploads: copy Desktop\BackupServer\database\uploads back to uploads\ in the project root.
# The file holds only INSERT statements (+ sequence values) for every table - no roles, no CREATE/DROP, no grants.
# Structure comes from sql\1_create_database_and_users.sql + sql\2_create_tables.sql in the repo.
#
# Restore when data is lost:
#   1. (only if the DB / tables are gone) run sql\1_create_database_and_users.sql and sql\2_create_tables.sql
#   2. stop the backend, then run the latest data file as postgres (superuser, needed to switch off FK checks) on database "<db>":
#        HeidiSQL: session as postgres on DB <db> -> open file -> F9
#        psql -U postgres -h localhost -d sp_system -v ON_ERROR_STOP=1 -f <file>.sql
#   FULL REPLACE: the file first DELETEs every row of every backed-up table, then INSERTs the backup rows
#   and sets the sequences to the backup values -> the tables end up exactly as they were at backup time.
#   Rows added / changed after the backup are lost. Tables not in the backup (e.g. public.log) are not touched.
#   The whole file runs in one transaction: on any error nothing is changed.
param([int]$Keep = 30)
$ErrorActionPreference = 'Stop'
$root    = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$bakRoot = Join-Path ([Environment]::GetFolderPath('Desktop')) 'BackupServer\database'
$outDir  = Join-Path $bakRoot 'db-backups'
$upDst   = Join-Path $bakRoot 'uploads'
$log     = Join-Path $bakRoot 'backup.log'
New-Item -ItemType Directory -Force $outDir | Out-Null
function Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m" | Add-Content -Encoding utf8 $log }

# tables that are not part of the system (not in sql\2_create_tables.sql)
$excludeTables = @('public.log')

$tmpDump = $null
$failed  = $false
try {
    # Read DATABASE_URL from backend\.env
    $line = Get-Content (Join-Path $root 'backend\.env') | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
    if (-not $line) { throw 'DATABASE_URL not found in backend\.env' }
    $url = ($line -split '=', 2)[1].Trim().Trim('"')
    if ($url -notmatch '^[^:]+://([^:]+):([^@]*)@([^:/]+):?(\d*)/(.+)$') { throw "Cannot parse DATABASE_URL" }
    $user, $pass, $dbHost, $port, $db = $Matches[1], $Matches[2], $Matches[3], $Matches[4], $Matches[5]
    if (-not $port) { $port = '5432' }

    $pgDump = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe' | Sort-Object FullName -Descending | Select-Object -First 1 -Expand FullName
    $bin = Split-Path $pgDump
    $pgIsReady = Join-Path $bin 'pg_isready.exe'

    # Wait up to ~3 minutes for PostgreSQL to come up after boot
    for ($i = 0; $i -lt 36; $i++) {
        & $pgIsReady -h $dbHost -p $port | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 5
    }

    $stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
    $file = Join-Path $outDir ("{0}_data_{1}.sql" -f $db, $stamp)
    $tmpDump = "$file.part"
    $env:PGPASSWORD = $pass

    # Data only, one INSERT per row with column names.
    # Foreign-key checks are switched off for the whole restore (session_replication_role, see header),
    # so delete / insert order and circular keys do not matter.
    $dumpArgs = @('-h', $dbHost, '-p', $port, '-U', $user, '-F', 'p', '-E', 'UTF8',
                  '--data-only', '--column-inserts', '-f', $tmpDump)
    foreach ($t in $excludeTables) { $dumpArgs += @('--exclude-table', $t) }
    & $pgDump @dumpArgs $db
    if ($LASTEXITCODE -ne 0) { throw "pg_dump exit code $LASTEXITCODE" }

    $utf8 = New-Object Text.UTF8Encoding $false
    # strip psql-only meta commands (\restrict, \unrestrict ...) so HeidiSQL can run the file
    $lines = [IO.File]::ReadAllLines($tmpDump, $utf8)
    $dump = ($lines | Where-Object { $_ -notmatch '^\\' }) -join "`r`n"

    # every table in the dump (pg_dump writes this comment for each table, empty ones too) -> wiped before the inserts
    $tables = $lines | ForEach-Object {
        if ($_ -match '^-- Data for Name: (\S+); Type: TABLE DATA; Schema: (\S+);') { "$($Matches[2]).$($Matches[1])" }
    } | Select-Object -Unique
    if (-not $tables) { throw 'No tables found in the dump' }
    $deletes = ($tables | ForEach-Object { "DELETE FROM $_;" }) -join "`r`n"

    $header = @"
--
-- SP System - DATA ONLY backup of database "$db" (INSERT for every row + sequence values)
-- Created: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
--
-- No roles, tables or grants in this file. If the database / tables are gone, first run (from the repo):
--   sql\1_create_database_and_users.sql  then  sql\2_create_tables.sql
--
-- Restore: stop the backend, open a session as postgres (superuser - needed to switch off FK checks)
-- on database "$db", run all of this file.
--   HeidiSQL: open file -> F9    psql: psql -U postgres -h localhost -d $db -v ON_ERROR_STOP=1 -f <this file>
-- FULL REPLACE: all rows of the tables below are DELETED first, then the backup rows are inserted
-- and the sequences are set back -> the tables are exactly as they were at backup time.
-- Rows added / changed after the backup are lost. Other tables (e.g. public.log) are not touched.
-- One transaction: on any error nothing is changed.
-- Keep this file private: it contains all data (users, password hashes, uploaded files).
--

BEGIN;

-- foreign-key checks off until COMMIT (LOCAL = reverts by itself at the end of the transaction)
SET LOCAL session_replication_role = replica;

-- wipe the current data
$deletes

"@
    $footer = "`r`n`r`nCOMMIT;`r`n`r`n-- restore the normal search_path for this session (the dump cleared it)`r`nRESET search_path;`r`n"
    [IO.File]::WriteAllText($file, ($header -replace "`r?`n", "`r`n") + $dump + $footer, $utf8)
    Log "OK  $file ($([math]::Round((Get-Item $file).Length/1KB)) KB)"

    # keep only the newest $Keep data backups (older full backups named <db>_<stamp>.sql are left alone)
    Get-ChildItem $outDir -Filter "${db}_data_*.sql" | Sort-Object LastWriteTime -Descending | Select-Object -Skip $Keep | Remove-Item -Force
}
catch { Log "FAIL  $_"; $failed = $true }
finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    if ($tmpDump) { Remove-Item $tmpDump -Force -ErrorAction SilentlyContinue }
}

# Uploaded Excel files (not in the DB backup) -> mirror to Desktop\BackupServer\database\uploads
# /MIR: the copy matches uploads\ exactly (files deleted in uploads\ are deleted from the copy too)
try {
    $upSrc = Join-Path $root 'uploads'
    if (Test-Path $upSrc) {
        robocopy $upSrc $upDst /MIR /R:2 /W:5 /NP /NFL /NDL /NJH /NJS | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "robocopy exit code $LASTEXITCODE" }
        Log "OK  uploads -> $upDst"
    } else { Log "SKIP  uploads folder not found: $upSrc" }
}
catch { Log "FAIL uploads  $_"; $failed = $true }

if ($failed) { exit 1 }
