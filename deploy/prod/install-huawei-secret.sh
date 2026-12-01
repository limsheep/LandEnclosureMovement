#!/usr/bin/env bash
# Runs on the production host after /root/le-huawei-secret has been uploaded.
# Preflights the AGC client secret against Huawei's token endpoint, and only
# enables authorization-code exchange when the secret is valid.
set -e
trap 'rm -f /root/le-huawei-secret /root/le-huawei-secret.clean' EXIT

APP_USER="${APP_USER:-lim}"
HUAWEI_CLIENT_ID="${HUAWEI_CLIENT_ID:-6917623325908891395}"

# Strip accidental CR/LF from the uploaded secret file.
tr -d '\r\n' < /root/le-huawei-secret > /root/le-huawei-secret.clean
mv /root/le-huawei-secret.clean /root/le-huawei-secret
if [ "$(wc -c < /root/le-huawei-secret)" -lt 8 ]; then
  echo "[huawei] secret file is empty/too short" >&2
  exit 3
fi

# One invalid-code request checks client_id + client_secret. Invalid client
# secret must abort before touching the live config.
resp=$(curl -sS -m 15 -X POST https://oauth-login.cloud.huawei.com/oauth2/v3/token \
  -H 'content-type: application/x-www-form-urlencoded' \
  --data-urlencode grant_type=authorization_code \
  --data-urlencode code=le-preflight-invalid-code \
  --data-urlencode client_id="$HUAWEI_CLIENT_ID" \
  --data-urlencode client_secret@/root/le-huawei-secret)
echo "[huawei] token endpoint preflight: $resp"
case "$resp" in
  *invalid\ client_secret*|*'"error":1203'*|*'"error": "1203"'*)
    echo "[huawei] client_secret rejected by Huawei; not enabling code exchange" >&2
    exit 3
    ;;
esac

install -d -m 750 -o root -g "$APP_USER" /etc/land-enclosure
install -m 600 -o "$APP_USER" -g "$APP_USER" /root/le-huawei-secret /etc/land-enclosure/huawei-client-secret
rm -f /root/le-huawei-secret
mkdir -p /etc/systemd/system/land-enclosure.service.d
cat > /etc/systemd/system/land-enclosure.service.d/huawei-secret.conf <<'EOF'
[Service]
Environment=HUAWEI_CLIENT_SECRET_FILE=/etc/land-enclosure/huawei-client-secret
EOF
chmod 600 /etc/systemd/system/land-enclosure.service.d/huawei-secret.conf
systemctl daemon-reload
systemctl restart land-enclosure
sleep 1
curl -fsS http://127.0.0.1:8787/v1/health
echo
journalctl -u land-enclosure -n 4 --no-pager | grep -E '华为登录|Started' || true
