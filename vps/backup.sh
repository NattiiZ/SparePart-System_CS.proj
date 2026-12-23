#!/usr/bin/env bash
# Backup (every 4 hours) of the database and uploads into ~/backups, keeps 14 days
set -euo pipefail
umask 077
DIR=$HOME/backups; TS=$(date +%Y%m%d_%H%M%S)
mkdir -p "$DIR" "$HOME/sparepart/uploads"
URL=$(grep '^DATABASE_URL=' "$HOME/sparepart/backend/.env" | cut -d= -f2- | sed 's/+psycopg//')
pg_dump -Fc -f "$DIR/.tmp.dump" "$URL"
pg_restore -l "$DIR/.tmp.dump" > /dev/null
mv "$DIR/.tmp.dump" "$DIR/sp_system_auto_$TS.dump"
tar -czf "$DIR/uploads_auto_$TS.tar.gz" -C "$HOME/sparepart" uploads
find "$DIR" -maxdepth 1 -type f \( -name 'sp_system_auto_*.dump' -o -name 'uploads_auto_*.tar.gz' \) -mtime +13 -delete
echo "Backup done: $TS"
