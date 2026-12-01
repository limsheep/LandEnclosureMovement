#!/usr/bin/env bash
# Enable HTTPS for the production nginx frontend.
#
# - Uses the sslip.io wildcard DNS name for the bare IP by default:
#     120-25-102-120.sslip.io -> 120.25.102.120
# - Issues a Let's Encrypt certificate with acme.sh (HTTP-01 webroot).
# - Writes /etc/nginx/conf.d/land-enclosure-ssl.conf and reloads nginx.
#
# Idempotent: rerunning reuses the existing certificate and config.
#
# Usage:
#   TLS_DOMAIN=120-25-102-120.sslip.io ACME_EMAIL=you@example.com bash setup-https.sh
set -euo pipefail

TLS_DOMAIN="${TLS_DOMAIN:-120-25-102-120.sslip.io}"
ACME_EMAIL="${ACME_EMAIL:-}"
APP_PORT="${APP_PORT:-8787}"
WEBROOT="${WEBROOT:-/var/www/acme}"
SSL_DIR="/etc/nginx/ssl/$TLS_DOMAIN"
ACME_HOME="${ACME_HOME:-/root/.acme.sh}"
ACME_BIN="$ACME_HOME/acme.sh"

log() { echo "[https] $*"; }

mkdir -p "$WEBROOT/.well-known/acme-challenge"
chmod -R 755 "$WEBROOT"
echo ok > "$WEBROOT/.well-known/acme-challenge/ping"

# A dedicated :80 server block for this hostname: ACME challenge + a JSON
# fallback. The existing default_server block keeps serving the bare IP.
cat > /etc/nginx/conf.d/land-enclosure-acme.conf <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $TLS_DOMAIN;

    client_max_body_size 32m;

    location ^~ /.well-known/acme-challenge/ {
        root $WEBROOT;
        default_type text/plain;
        try_files \$uri =404;
    }

    location /v1/ {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location = /v1/health {
        proxy_pass http://127.0.0.1:$APP_PORT/v1/health;
    }

    location = / {
        default_type application/json;
        return 200 '{"service":"land-enclosure","status":"ok","api":"/v1"}';
    }

    location / {
        default_type application/json;
        return 404 '{"error":{"code":"NOT_FOUND","message":"接口不存在"}}';
    }
}
EOF

nginx -t
systemctl enable nginx >/dev/null 2>&1 || true
systemctl reload nginx
curl -fsS "http://$TLS_DOMAIN/.well-known/acme-challenge/ping" >/dev/null
log "ACME webroot reachable on http://$TLS_DOMAIN"

if [ ! -x "$ACME_BIN" ]; then
  log "installing acme.sh"
  mkdir -p "$ACME_HOME"
  if [ -n "${ACME_LOCAL_SCRIPT:-}" ] && [ -f "$ACME_LOCAL_SCRIPT" ]; then
    cp "$ACME_LOCAL_SCRIPT" "$ACME_BIN"
    chmod +x "$ACME_BIN"
  elif [ -n "$ACME_EMAIL" ]; then
    curl -fsSL https://get.acme.sh | sh -s "email=$ACME_EMAIL" || true
  else
    curl -fsSL https://get.acme.sh | sh || true
  fi
fi
if [ ! -x "$ACME_BIN" ]; then
  echo "[https] acme.sh is not available; download it locally and pass ACME_LOCAL_SCRIPT=/tmp/acme.sh" >&2
  exit 1
fi

if [ ! -s "$SSL_DIR/fullchain.pem" ] || [ ! -s "$SSL_DIR/privkey.pem" ]; then
  log "issuing certificate for $TLS_DOMAIN"
  mkdir -p "$SSL_DIR"
  if [ -n "$ACME_EMAIL" ]; then
    "$ACME_BIN" --home "$ACME_HOME" --register-account -m "$ACME_EMAIL" --server letsencrypt 2>/dev/null || true
  fi
  "$ACME_BIN" --home "$ACME_HOME" --issue -d "$TLS_DOMAIN" -w "$WEBROOT" \
    --keylength ec-256 --server letsencrypt
  "$ACME_BIN" --home "$ACME_HOME" --install-cert -d "$TLS_DOMAIN" --ecc \
    --key-file "$SSL_DIR/privkey.pem" \
    --fullchain-file "$SSL_DIR/fullchain.pem" \
    --reloadcmd "systemctl reload nginx"
  # acme.sh 手动复制安装时没有 cron，补一条每日续期。
  if ! crontab -l 2>/dev/null | grep -q "$ACME_BIN --cron"; then
    (crontab -l 2>/dev/null || true; \
     echo "15 3 * * * $ACME_BIN --cron --home $ACME_HOME > /dev/null 2>&1") | crontab -
    log "renewal cron installed"
  fi
else
  log "certificate already present, skip issuance"
fi

cat > /etc/nginx/conf.d/land-enclosure-ssl.conf <<EOF
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name $TLS_DOMAIN;

    ssl_certificate     $SSL_DIR/fullchain.pem;
    ssl_certificate_key $SSL_DIR/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_session_cache   shared:SSL:10m;
    ssl_session_timeout 1d;
    ssl_prefer_server_ciphers off;

    client_max_body_size 32m;
    access_log /var/log/nginx/land-enclosure.access.log main;

    proxy_http_version 1.1;
    proxy_set_header Host              \$host;
    proxy_set_header X-Real-IP         \$remote_addr;
    proxy_set_header X-Forwarded-For   \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
    proxy_connect_timeout 5s;
    proxy_read_timeout    60s;

    location /v1/ {
        proxy_pass http://127.0.0.1:$APP_PORT;
    }

    location = /v1/health {
        proxy_pass http://127.0.0.1:$APP_PORT/v1/health;
    }

    location = /health {
        proxy_pass http://127.0.0.1:$APP_PORT/v1/health;
    }

    location = / {
        default_type application/json;
        return 200 '{"service":"land-enclosure","status":"ok","api":"/v1"}';
    }

    location / {
        default_type application/json;
        return 404 '{"error":{"code":"NOT_FOUND","message":"接口不存在"}}';
    }
}
EOF

nginx -t
systemctl reload nginx
log "HTTPS enabled: https://$TLS_DOMAIN/v1"
curl -fsS "https://$TLS_DOMAIN/v1/health" && echo
