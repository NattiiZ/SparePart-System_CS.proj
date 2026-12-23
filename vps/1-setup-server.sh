#!/usr/bin/env bash
# Step 1: base setup of a VPS (Ubuntu 22.04): PostgreSQL 17, Python 3.12, Node.js 22, nginx, certbot,
# firewall and fail2ban. Nothing project-specific. Safe to run again. See docs/vps-server.md
#   sudo bash vps/1-setup-server.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with: sudo bash vps/1-setup-server.sh"; exit 1; }
. /etc/os-release
[ "$VERSION_CODENAME" = jammy ] || { echo "STOP: written for Ubuntu 22.04"; exit 1; }
export DEBIAN_FRONTEND=noninteractive
step() { printf '\n== %s\n' "$*"; }
ARCH=$(dpkg --print-architecture)
K=/etc/apt/keyrings
S=/etc/apt/sources.list.d

step "Add package sources"
apt-get update
apt-get install -y curl gnupg ca-certificates
install -d -m 755 "$K"
curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o "$K/pgdg.asc"
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key -o "$K/nodesource.asc"
chmod 644 "$K/pgdg.asc" "$K/nodesource.asc"
echo "deb [arch=$ARCH signed-by=$K/pgdg.asc] https://apt.postgresql.org/pub/repos/apt jammy-pgdg main" > "$S/pgdg.list"
echo "deb [arch=$ARCH signed-by=$K/nodesource.asc] https://deb.nodesource.com/node_22.x nodistro main" > "$S/nodesource.list"
curl -fsSL 'https://keyserver.ubuntu.com/pks/lookup?op=get&search=0xF23C5A6CF475977595C89F51BA6932366A755776' -o "$K/deadsnakes.asc"
gpg --show-keys --with-colons "$K/deadsnakes.asc" 2>/dev/null | grep -q '^fpr:*F23C5A6CF475977595C89F51BA6932366A755776:' || { echo "STOP: wrong key for the Python packages"; exit 1; }
chmod 644 "$K/deadsnakes.asc"
echo "deb [arch=$ARCH signed-by=$K/deadsnakes.asc] https://ppa.launchpadcontent.net/deadsnakes/ppa/ubuntu jammy main" > "$S/deadsnakes.list"
apt-get update

step "Install"
apt-get install -y postgresql-17 python3.12 python3.12-venv nodejs nginx certbot python3-certbot-nginx \
  git openssl ufw fail2ban python3-systemd unattended-upgrades
apt-get clean

step "Start page until a project is placed"
if [ -L /etc/nginx/sites-enabled/default ]; then
  rm /etc/nginx/sites-enabled/default
  cat > /etc/nginx/sites-available/placeholder <<'E'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_tokens off;
    default_type text/plain;
    location / { return 200 "Server is ready\n"; }
}
E
  ln -sf /etc/nginx/sites-available/placeholder /etc/nginx/sites-enabled/placeholder
fi
nginx -t
systemctl enable --now postgresql nginx
systemctl reload nginx

step "Firewall: allow SSH and web only"
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

step "fail2ban: guard SSH (reads the journal, there may be no auth.log)"
printf '[sshd]\nenabled = true\nbackend = systemd\n' > /etc/fail2ban/jail.d/sshd.local
systemctl enable fail2ban
systemctl restart fail2ban
sleep 2

step "Check"
python3.12 --version
echo "Node $(node --version), npm $(npm --version)"
(cd /tmp && sudo -u postgres psql -Atc "select 'PostgreSQL '||current_setting('server_version')||', listening on '||current_setting('listen_addresses')")
for s in ssh postgresql@17-main nginx fail2ban; do echo "$s: $(systemctl is-active "$s" || true)"; done
echo "Web page: $(curl -s -m 5 http://127.0.0.1/ || echo FAILED)"
fail2ban-client status sshd | grep -E 'Total failed|Currently banned' || echo "PROBLEM: fail2ban is not guarding SSH"
ufw status
echo "DONE"
