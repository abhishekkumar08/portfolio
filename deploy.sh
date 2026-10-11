#!/usr/bin/env bash
# One-shot deploy of the built site to the Oracle Cloud VM.
# Serves the static site with Caddy's file-server on PORT (default 8080),
# as its own systemd service — it does NOT touch the existing AceLab/Caddy setup.
#
# Prereqs you do ONCE in the Oracle Cloud console (see DEPLOY.md):
#   VCN > Security List > Add Ingress Rule: Source 0.0.0.0/0, TCP, dest port 8080
#
# Usage:  ./deploy.sh         (builds fresh, then deploys)
#         SKIP_BUILD=1 ./deploy.sh   (deploy the existing dist/ as-is)

set -euo pipefail

KEY="${KEY:-$HOME/Downloads/your-vm-key.key}"
HOST="${HOST:-ubuntu@YOUR_VM_IP}"
PORT="${PORT:-8080}"
REMOTE_DIR="/var/www/abhishek-universe"
HERE="$(cd "$(dirname "$0")" && pwd)"
ZIP="/tmp/abhishek-universe-dist.zip"

chmod 400 "$KEY" 2>/dev/null || true

if [ "${SKIP_BUILD:-0}" != "1" ]; then
  echo "→ building…"
  ( cd "$HERE" && npm run build )
fi

echo "→ zipping dist…"
( cd "$HERE/dist" && rm -f "$ZIP" && zip -r -q "$ZIP" . )

echo "→ uploading to $HOST…"
scp -i "$KEY" -o StrictHostKeyChecking=accept-new "$ZIP" "$HOST:/tmp/abhishek-universe-dist.zip"

echo "→ installing on VM…"
ssh -i "$KEY" -o StrictHostKeyChecking=accept-new "$HOST" "PORT=$PORT REMOTE_DIR=$REMOTE_DIR bash -s" <<'REMOTE'
set -euo pipefail

# Install Caddy only if it isn't already present (AceLab likely installed it).
if ! command -v caddy >/dev/null 2>&1; then
  echo "  installing caddy…"
  sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl >/dev/null
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y >/dev/null
  sudo apt-get install -y caddy >/dev/null
fi

echo "  unpacking to $REMOTE_DIR…"
sudo rm -rf "$REMOTE_DIR"
sudo mkdir -p "$REMOTE_DIR"
sudo unzip -o -q /tmp/abhishek-universe-dist.zip -d "$REMOTE_DIR"

echo "  writing systemd service (portfolio.service on :$PORT)…"
sudo tee /etc/systemd/system/portfolio.service >/dev/null <<UNIT
[Unit]
Description=Abhishek Universe static portfolio
After=network.target

[Service]
ExecStart=/usr/bin/caddy file-server --root $REMOTE_DIR --listen :$PORT
Restart=on-failure

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now portfolio
sudo systemctl restart portfolio

# Host firewall (Oracle images ship with strict iptables/ufw).
sudo ufw allow "${PORT}"/tcp >/dev/null 2>&1 || true

sleep 1
echo "  local check: $(curl -sI http://localhost:${PORT} | head -1)"
REMOTE

echo ""
echo "✓ Deployed.  →  http://YOUR_VM_IP:${PORT}"
echo "  If it doesn't load, add an Oracle Cloud ingress rule for TCP ${PORT} (see DEPLOY.md)."
