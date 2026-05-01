#!/usr/bin/env bash
set -euo pipefail
APP_DIR=/var/www/portal-and-email
DOMAIN=${1:-_}
if [ "$EUID" -ne 0 ]; then
  echo "Run as root: sudo bash deploy/install-vps.sh your-domain.com"
  exit 1
fi
apt update
apt install -y curl nginx ufw ca-certificates gnupg
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt install -y nodejs
fi
npm install -g pm2
mkdir -p "$APP_DIR"
rsync -a --delete ./ "$APP_DIR"/
cd "$APP_DIR"
npm install --omit=dev
mkdir -p storage/emails storage/attachments
cp deploy/nginx-vps.conf /etc/nginx/sites-available/portal-and-email
sed -i "s/__DOMAIN__/${DOMAIN}/g" /etc/nginx/sites-available/portal-and-email
ln -sf /etc/nginx/sites-available/portal-and-email /etc/nginx/sites-enabled/portal-and-email
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl restart nginx
pm2 start ecosystem.config.js
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true
ufw allow 80/tcp || true
ufw allow 443/tcp || true
ufw allow 25/tcp || true
echo "Done. App proxy: http://${DOMAIN} -> 127.0.0.1:3005"
echo "Next: install SSL with certbot if domain is ready."
