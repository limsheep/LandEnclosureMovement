#!/usr/bin/env bash
# Runs on the production host after /root/le-admin-token has been uploaded.
set -e
trap 'rm -f /root/le-admin-token' EXIT

APP_USER="${APP_USER:-lim}"
install -d -m 750 -o root -g "$APP_USER" /etc/land-enclosure
install -m 600 -o "$APP_USER" -g "$APP_USER" /root/le-admin-token /etc/land-enclosure/admin-token
mkdir -p /etc/systemd/system/land-enclosure.service.d
cat > /etc/systemd/system/land-enclosure.service.d/admin-token.conf <<'EOF'
[Service]
Environment=ADMIN_TOKEN_FILE=/etc/land-enclosure/admin-token
EOF
chmod 600 /etc/systemd/system/land-enclosure.service.d/admin-token.conf
systemctl daemon-reload
systemctl restart land-enclosure
sleep 1
curl -fsS http://127.0.0.1:8787/v1/health
echo
journalctl -u land-enclosure -n 6 --no-pager | grep -E '反馈后台|Started' || true
