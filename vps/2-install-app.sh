#!/usr/bin/env bash
# Step 2: put the project online. You type the passwords here; they are only saved in backend/.env
# The project must be in /home/deploy/sparepart and already built. See docs/vps-server.md
#   sudo bash vps/2-install-app.sh
# Safe to run again (also to change passwords or keys). Never deletes data.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with: sudo bash vps/2-install-app.sh"; exit 1; }
U=deploy; H=/home/deploy; APP=$H/sparepart; ENVF=$APP/backend/.env
umask 022
step() { printf '\n== %s\n' "$*"; }
pg() { (cd /tmp && runuser -u postgres -- psql -q -X -v ON_ERROR_STOP=1 "$@"); }
as_user() { runuser -u "$U" -- env HOME="$H" XDG_RUNTIME_DIR="/run/user/$(id -u "$U")" "$@"; }
ask() { # ask VARIABLE "text" required|optional
  local v
  while :; do
    read -rs -p "$2: " v; echo
    [ -z "$v" ] && [ "$3" = required ] && { echo "  cannot be empty"; continue; }
    printf -v "$1" %s "$v"; [ -z "$v" ] && echo "  (skipped)" || echo "  (received ${#v} characters)"; return
  done
}
[ -x "$APP/backend/.venv/bin/uvicorn" ] && [ -f "$APP/frontend/dist/index.html" ] || { echo "STOP: project is not built"; exit 1; }

DOMAIN=$(sed -n 's#^FRONTEND_URL=https://##p' "$ENVF" 2>/dev/null || true)   # keep the domain when run again
[ -n "$DOMAIN" ] || read -r -p "Domain of the website (its DNS must already point to this server): " DOMAIN
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "STOP: bad domain name"; exit 1; }

echo "Paste or type each value, then press Enter. Nothing is shown while you type."
ask ADMIN_PW "Database password of sp_admin" required
ask DEV_PW "Database password of sp_dev" required
ask STORAGE_KEY "STORAGE_API_KEY (Enter = none)" optional
ask DISPLAY_KEY "DISPLAY_API_KEY (Enter = none)" optional
export ADMIN_PW DEV_PW STORAGE_KEY DISPLAY_KEY DOMAIN

#BEGIN-DB
step "Database"
if [ "$(pg -At -d postgres -c "select count(*) from pg_database where datname='sp_system'")" = 0 ]; then
  # throw-away passwords first; the real ones are set below without any quoting problem
  sed "s/CHANGE_ME_ADMIN/$(openssl rand -hex 16)/; s/CHANGE_ME_DEV/$(openssl rand -hex 16)/; s/CHANGE_ME_APP/$(openssl rand -hex 16)/" "$APP/sql/1_create_database_and_users.sql" | pg -d postgres
  echo "Created database sp_system"
fi
if [ "$(pg -At -d sp_system -c "select count(*) from pg_tables where schemaname='public'")" = 0 ]; then
  pg -d sp_system < "$APP/sql/2_create_tables.sql" > /dev/null
  echo "Created tables"
fi
pg -d postgres <<'SQL'
\getenv a ADMIN_PW
\getenv d DEV_PW
ALTER ROLE sp_admin PASSWORD :'a';
ALTER ROLE sp_dev PASSWORD :'d';
SQL
#END-DB

#BEGIN-ENV
step "Settings file"
python3 - > "$ENVF.new" <<'PY'
import os
from urllib.parse import quote
e = os.environ
q = lambda s: "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"
print("DATABASE_URL=postgresql+psycopg://sp_admin:%s@127.0.0.1:%s/sp_system" % (quote(e["ADMIN_PW"], safe=""), e.get("PGPORT", "5432")))
print("FRONTEND_URL=https://" + e["DOMAIN"])
print("FILE_STORAGE=local")
print("STORAGE_API_KEY=" + q(e["STORAGE_KEY"]))
print("DISPLAY_API_KEY=" + q(e["DISPLAY_KEY"]))
PY
chmod 600 "$ENVF.new"
#END-ENV
chown "$U:$U" "$ENVF.new"
mv "$ENVF.new" "$ENVF"
unset ADMIN_PW DEV_PW STORAGE_KEY DISPLAY_KEY

step "Backend service"
cat > /etc/systemd/system/sparepart.service <<E1
[Unit]
Description=SparePart backend
After=network.target postgresql.service

[Service]
User=$U
WorkingDirectory=$APP/backend
ExecStart=$APP/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8080 --workers 2 --proxy-headers
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
E1
echo "$U ALL=(root) NOPASSWD: /usr/bin/systemctl restart sparepart" > /etc/sudoers.d/sparepart-deploy
chmod 440 /etc/sudoers.d/sparepart-deploy
visudo -cqf /etc/sudoers.d/sparepart-deploy || { rm /etc/sudoers.d/sparepart-deploy; echo "STOP: bad sudo rule"; exit 1; }
systemctl daemon-reload
systemctl enable -q sparepart
systemctl restart sparepart
for _ in $(seq 20); do curl -fs -m 3 http://127.0.0.1:8080/status >/dev/null && break; sleep 1; done
curl -fs -m 3 http://127.0.0.1:8080/status >/dev/null || { journalctl -u sparepart -n 25 --no-pager; echo "STOP: backend did not start"; exit 1; }
echo "Backend: running"
install -o "$U" -g "$U" -m 755 "$APP/vps/backup.sh" "$H/"
bash "$APP/vps/use-app-db-user.sh"   # website uses the limited database user

step "Website"
if ! grep -qs 'managed by Certbot' /etc/nginx/sites-available/sparepart; then
  cat > /etc/nginx/sites-available/sparepart <<E2
server {
    listen 80;
    server_name $DOMAIN;
    root $APP/frontend/dist;
    index index.html;
    client_max_body_size 25M;

    location /api/ {
        proxy_pass http://127.0.0.1:8080/;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
    location / { try_files \$uri /index.html; }
}
E2
fi
ln -sf /etc/nginx/sites-available/sparepart /etc/nginx/sites-enabled/sparepart
rm -f /etc/nginx/sites-enabled/placeholder
nginx -t
systemctl reload nginx

step "First login account"
if [ "$(pg -At -d sp_system -c 'select count(*) from users')" = 0 ]; then
  (cd "$APP/backend" && as_user .venv/bin/python -m app.create_admin) || echo "PROBLEM: account not created, run this script again"
else echo "Accounts already exist"; fi

step "SSL certificate (certbot asks for your email and its terms)"
certbot --nginx -d "$DOMAIN" --redirect --keep-until-expiring || echo "PROBLEM: no SSL yet, run this script again"

step "Automatic deploy and backup"
install -o "$U" -g "$U" -m 755 "$APP/vps/deploy.sh" "$APP/vps/backup.sh" "$H/"
as_user mkdir -p "$H/.config/systemd/user"
install -o "$U" -g "$U" -m 644 "$APP"/vps/systemd/sparepart-* "$H/.config/systemd/user/"
[ -f "$H/.deployed-commit" ] || as_user bash -c 'git -C ~/sparepart rev-parse HEAD > ~/.deployed-commit'
loginctl enable-linger "$U"
as_user systemctl --user daemon-reload
as_user systemctl --user enable --now sparepart-deploy.timer sparepart-backup.timer
as_user "$H/backup.sh"

step "Check"
echo "Website: $(curl -s -m 10 -o /dev/null -w '%{http_code}' "https://$DOMAIN/" || true) (200 = OK)"
echo "API:     $(curl -s -m 10 -o /dev/null -w '%{http_code}' "https://$DOMAIN/api/status" || true) (200 = OK)"
for s in sparepart nginx postgresql@17-main fail2ban; do echo "$s: $(systemctl is-active "$s" || true)"; done
echo "DONE: https://$DOMAIN"
