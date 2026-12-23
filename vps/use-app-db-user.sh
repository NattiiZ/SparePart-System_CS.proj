#!/usr/bin/env bash
# Make the website connect to PostgreSQL as sp_app (data only) instead of sp_admin (owner of the tables).
#   sudo bash vps/use-app-db-user.sh
# Creates a new random password for sp_app. Safe to run again. Puts the old setting back if the site does not start.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with: sudo bash vps/use-app-db-user.sh"; exit 1; }
ENVF=/home/deploy/sparepart/backend/.env
pg() { (cd /tmp && runuser -u postgres -- psql -q -X -v ON_ERROR_STOP=1 "$@"); }
ready() { for _ in $(seq 20); do curl -fs -m 3 http://127.0.0.1:8080/status >/dev/null && return 0; sleep 1; done; return 1; }

APP_PW=$(openssl rand -hex 24); export APP_PW
#BEGIN-SQL
pg -d sp_system <<'SQL'
\getenv p APP_PW
BEGIN;
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='sp_app') THEN CREATE ROLE sp_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE; END IF; END $$;
ALTER ROLE sp_app PASSWORD :'p';
GRANT CONNECT ON DATABASE sp_system TO sp_app;
GRANT USAGE ON SCHEMA public TO sp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sp_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO sp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sp_admin IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sp_admin IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sp_app;
COMMIT;
SQL
#END-SQL
OLD=$(mktemp); cp "$ENVF" "$OLD"; trap 'rm -f "$OLD"' EXIT
#BEGIN-ENV
sed -i -E "s#^DATABASE_URL=.*#DATABASE_URL=postgresql+psycopg://sp_app:$APP_PW@127.0.0.1:5432/sp_system#" "$ENVF"
#END-ENV
chown deploy:deploy "$ENVF"; chmod 600 "$ENVF"
systemctl restart sparepart; sleep 2
if ready && (cd /home/deploy/sparepart/backend && runuser -u deploy -- .venv/bin/python -c '
from sqlalchemy import text
from app.database.connection import engine
with engine.connect() as c:
    print("Website database user:", c.execute(text("select current_user")).scalar(), "| accounts readable:", c.execute(text("select count(*) from users")).scalar())'); then
  runuser -u deploy -- env HOME=/home/deploy /home/deploy/backup.sh
  echo "DONE"
else
  cat "$OLD" > "$ENVF"; systemctl restart sparepart
  echo "PROBLEM: website did not start with sp_app, old setting restored"; exit 1
fi
