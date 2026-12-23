#!/usr/bin/env bash
# Update the website from GitHub.
#   bash deploy.sh            run by the timer every 30 seconds: follows main in auto mode, does nothing in manual mode
#   bash deploy.sh auto       auto mode: every merge into main goes online
#   bash deploy.sh manual     manual mode: nothing goes online until you say so
#   bash deploy.sh VERSION    put a tag, commit or "main" online now, and switch to manual mode
#   bash deploy.sh -f         rebuild and restart the current version
#   bash deploy.sh status     show mode and version
set -euo pipefail
MODEF=~/.deploy-mode; DONEF=~/.deployed-commit
exec 9> ~/.deploy.lock
if [ $# = 0 ]; then flock -n 9 || exit 0; else flock -w 300 9 || { echo "Another deploy is running"; exit 1; }; fi
cd ~/sparepart
MODE=$(cat "$MODEF" 2>/dev/null || echo auto)
OLD=$(cat "$DONEF")   # last commit that was deployed successfully; a failed one is retried
FORCE=0
case "${1:-}" in
  "") [ "$MODE" = auto ] || exit 0 ;;
  auto|manual) echo "$1" > "$MODEF"; echo "Mode: $1"; [ "$1" = auto ] || exit 0 ;;
  status) echo "Mode: $MODE"; echo "Online: $(git log -1 --format='%h %s' "$OLD")"; exit 0 ;;
  -f) FORCE=1 ;;
  -*) echo "Unknown option: $1"; exit 1 ;;
esac
git fetch -q --tags origin '+refs/heads/*:refs/remotes/origin/*'
case "${1:-}" in
  ""|auto) NEW=$(git rev-parse origin/main) ;;
  -f) NEW=$OLD ;;
  *) NEW=$(git rev-parse -q --verify "origin/$1^{commit}" || git rev-parse -q --verify "$1^{commit}") || { echo "Version not found: $1"; exit 1; }
     echo manual > "$MODEF"; echo "Mode: manual" ;;
esac
if [ "$OLD" = "$NEW" ] && [ "$FORCE" = 0 ]; then [ $# = 0 ] || echo "Already online: ${NEW:0:7}"; exit 0; fi
git reset -q --hard "$NEW"
echo "Updating ${OLD:0:7} -> ${NEW:0:7}"
if [ "$FORCE" = 1 ] || ! git diff --quiet "$OLD" "$NEW" -- backend/requirements.txt; then
  backend/.venv/bin/pip install -q --disable-pip-version-check -r backend/requirements.txt
fi
if [ "$FORCE" = 1 ] || ! git diff --quiet "$OLD" "$NEW" -- frontend/; then
  (cd frontend && npm ci --silent && npm run build)
fi
sudo -n /usr/bin/systemctl restart sparepart
sleep 2
for _ in $(seq 20); do curl -fs -m 3 http://127.0.0.1:8080/status >/dev/null && break; sleep 1; done
curl -fsS -m 10 http://127.0.0.1:8080/status > /dev/null
echo "$NEW" > "$DONEF"
echo "Deployed $(git log -1 --format='%h %s')"
