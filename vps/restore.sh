#!/usr/bin/env bash
# Put a backup back online (database + uploads). The current data is kept aside, not deleted.
#   sudo bash vps/restore.sh                    list the backups
#   sudo bash vps/restore.sh 20261231_060000    restore that one (asks you to type RESTORE)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with: sudo bash vps/restore.sh"; exit 1; }
U=deploy; H=/home/deploy; APP=$H/sparepart; B=$H/backups
pg() { (cd /tmp && runuser -u postgres -- psql -q -X -At -v ON_ERROR_STOP=1 "$@"); }
ready() { for _ in $(seq 20); do curl -fs -m 3 http://127.0.0.1:8080/status >/dev/null && return 0; sleep 1; done; return 1; }

TS=${1:-}
if [ -z "$TS" ]; then
  echo "Backups (newest last):"
  find "$B" -maxdepth 1 -name 'sp_system_auto_*.dump' -printf '%f\n' | sed 's/^sp_system_auto_//; s/\.dump$//' | sort
  exit 0
fi
[[ "$TS" =~ ^[0-9]{8}_[0-9]{6}$ ]] || { echo "STOP: write it like 20261231_060000"; exit 1; }
DUMP=$B/sp_system_auto_$TS.dump; TAR=$B/uploads_auto_$TS.tar.gz
[ -f "$DUMP" ] && [ -f "$TAR" ] || { echo "STOP: backup $TS not found"; exit 1; }
exec 9>> "$H/.deploy.lock"; flock -w 300 9 || { echo "STOP: a deploy is running"; exit 1; }

echo "Reading the backup into a separate database (the website stays online)..."
pg -d postgres -c "DROP DATABASE IF EXISTS sp_system_restore" 2>/dev/null
pg -d postgres -c "CREATE DATABASE sp_system_restore OWNER sp_admin ENCODING 'UTF8' TEMPLATE template0"
pg -d postgres -c "REVOKE ALL ON DATABASE sp_system_restore FROM PUBLIC" -c "GRANT CONNECT ON DATABASE sp_system_restore TO sp_app, sp_dev"
(cd /tmp && runuser -u postgres -- pg_restore --exit-on-error -d sp_system_restore) < "$DUMP"
rm -rf -- "$APP/.uploads-restore"; mkdir "$APP/.uploads-restore"
tar -xzf "$TAR" -C "$APP/.uploads-restore" --no-same-owner
chown -R "$U:$U" "$APP/.uploads-restore"
count() { pg -d "$1" -c "select (select count(*) from orders)||' orders, '||(select count(*) from packing_lists)||' packing lists, '||(select count(*) from users)||' users'"; }
echo "Online now: $(count sp_system || echo 'cannot be read')"
echo "Backup:     $(count sp_system_restore)"
read -r -p "Type RESTORE to put the backup online: " answer
if [ "$answer" != RESTORE ]; then
  pg -d postgres -c "DROP DATABASE sp_system_restore"; rm -rf -- "$APP/.uploads-restore"
  echo "Cancelled, nothing was changed"; exit 1
fi

OLD=before_restore_$(date +%Y%m%d_%H%M%S)
mkdir -p "$APP/uploads"
systemctl stop sparepart
undo() { trap - ERR; echo "PROBLEM: could not switch, starting the website with the old data"
  pg -d postgres -c "ALTER DATABASE sp_system WITH ALLOW_CONNECTIONS true" || true
  systemctl start sparepart; exit 1; }
trap undo ERR
pg -d postgres -c "ALTER DATABASE sp_system WITH ALLOW_CONNECTIONS false"
pg -d postgres -c "select count(pg_terminate_backend(pid)) from pg_stat_activity where datname in ('sp_system','sp_system_restore')" >/dev/null
sleep 1
pg -d postgres <<SQL
BEGIN;
ALTER DATABASE sp_system RENAME TO sp_system_$OLD;
ALTER DATABASE sp_system_restore RENAME TO sp_system;
COMMIT;
SQL
trap - ERR
mv "$APP/uploads" "$H/uploads_$OLD"
mv "$APP/.uploads-restore/uploads" "$APP/uploads"
rmdir "$APP/.uploads-restore"
systemctl start sparepart
ready || { journalctl -u sparepart -n 25 --no-pager; echo "PROBLEM: backup is in place but the website did not start"; exit 1; }
echo "DONE: backup $TS is online"
echo "The data from before is kept in: database sp_system_$OLD and folder $H/uploads_$OLD"
echo "When you are sure you do not need it:"
echo "  sudo -u postgres dropdb sp_system_$OLD && rm -r $H/uploads_$OLD"
