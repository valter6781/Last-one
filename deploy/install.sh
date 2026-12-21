#!/usr/bin/env bash
# LAST ONE: install on your own server (Ubuntu/Debian). Run as root:
#   curl -fsSL https://raw.githubusercontent.com/valter6781/Last-one/main/deploy/install.sh | bash
# It installs Docker, downloads the game, builds it, and serves it over HTTPS with Caddy.
# Without your own domain it uses <ip>.sslip.io (free, gets a real HTTPS certificate),
# which Telegram Mini Apps need.
set -euo pipefail
IP=$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')
DOMAIN=${DOMAIN:-$(echo "$IP" | tr . -).sslip.io}
DIR=/opt/last-one
echo "== LAST ONE → https://$DOMAIN"

if ! command -v docker >/dev/null; then
  echo "== Installing Docker"
  curl -fsSL https://get.docker.com | sh
fi
apt-get update -qq && apt-get install -y -qq git ufw >/dev/null || true

if [ -d "$DIR/.git" ]; then git -C "$DIR" pull --ff-only; else git clone --depth 1 https://github.com/valter6781/Last-one.git "$DIR"; fi
cd "$DIR"

# Secrets stay on the server only (never in git).
if [ ! -f deploy/.env ]; then
  read -r -s -p "Telegram bot token (Enter to skip): " TOKEN </dev/tty || TOKEN=""
  echo
  { echo "PUBLIC_URL=https://$DOMAIN"; [ -n "$TOKEN" ] && echo "TELEGRAM_BOT_TOKEN=$TOKEN"; } > deploy/.env
  chmod 600 deploy/.env
fi
echo "DOMAIN=$DOMAIN" > deploy/domain.env

# Firewall: SSH + web only.
ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
yes | ufw enable >/dev/null 2>&1 || true

docker compose -f deploy/docker-compose.yml --env-file deploy/domain.env up -d --build
echo
echo "== Done! Game: https://$DOMAIN"
echo "   Update later:  bash $DIR/deploy/update.sh"
