#!/usr/bin/env bash
# 圈地运动服务端 · 生产服务器初始化（在服务器上以 root 执行）
#
# 幂等：重复执行只补差异。前提是 /tmp/land-enclosure.tar.gz 已上传，
# 内容为 code/server 的 src、package.json、package-lock.json、README.md。
#
# 环境变量：
#   LIM_PASSWORD  设置 lim 用户密码；为空则跳过（用户已存在时无需重设）
#   APP_USER      运行服务的用户，默认 lim
#   APP_DIR       应用目录，默认 /opt/land-enclosure
#   DATA_DIR      数据目录，默认 /var/lib/land-enclosure
#   APP_PORT      监听端口，默认 8787（只监听回环，由 nginx 对外）
#   ALLOW_DEV_AUTH  "1" 开放 POST /v1/auth/dev，默认 "0"（生产）
set -euo pipefail

APP_USER="${APP_USER:-lim}"
APP_DIR="${APP_DIR:-/opt/land-enclosure}"
DATA_DIR="${DATA_DIR:-/var/lib/land-enclosure}"
APP_PORT="${APP_PORT:-8787}"
ALLOW_DEV_AUTH="${ALLOW_DEV_AUTH:-0}"
PKG=/tmp/land-enclosure.tar.gz
SERVICE=land-enclosure

log() { printf '\n[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "must run as root" >&2; exit 1; }
[ -f "$PKG" ] || { echo "missing $PKG" >&2; exit 1; }

# ---------------------------------------------------------------- 1. 用户
log "1/8 用户 $APP_USER"
if id "$APP_USER" >/dev/null 2>&1; then
  echo "[skip] 用户已存在"
else
  useradd -m -s /bin/bash "$APP_USER"
  echo "[ok] 已创建"
fi
if [ -n "${LIM_PASSWORD:-}" ]; then
  printf '%s:%s\n' "$APP_USER" "$LIM_PASSWORD" | chpasswd
  echo "[ok] 密码已设置"
else
  echo "[skip] 未提供 LIM_PASSWORD，密码保持原样"
fi
usermod -aG wheel "$APP_USER"
echo "[ok] 已加入 wheel（sudo）组"

# ---------------------------------------------------------------- 2. Node / nginx
log "2/8 运行时与反向代理"
if ! command -v node >/dev/null 2>&1; then
  dnf install -y nodejs >/dev/null
  echo "[ok] 已安装 nodejs"
else
  echo "[skip] node $(node -v) 已存在"
fi
if ! command -v npm >/dev/null 2>&1; then
  dnf install -y npm >/dev/null
  echo "[ok] 已安装 npm"
else
  echo "[skip] npm $(npm -v) 已存在"
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || { echo "node >= 20 required, got $(node -v)" >&2; exit 1; }

if ! command -v nginx >/dev/null 2>&1; then
  dnf install -y nginx >/dev/null
  echo "[ok] 已安装 nginx"
else
  echo "[skip] $(nginx -v 2>&1) 已存在"
fi

# ---------------------------------------------------------------- 3. 目录
log "3/8 目录"
install -d -o "$APP_USER" -g "$APP_USER" -m 0755 "$APP_DIR"
install -d -o "$APP_USER" -g "$APP_USER" -m 0750 "$DATA_DIR"
echo "[ok] $APP_DIR / $DATA_DIR"

# ---------------------------------------------------------------- 4. 代码
log "4/8 解包代码"
systemctl stop "$SERVICE" 2>/dev/null || true
rm -rf "$APP_DIR/app.new"
install -d -o "$APP_USER" -g "$APP_USER" -m 0755 "$APP_DIR/app.new"
tar -xzf "$PKG" -C "$APP_DIR/app.new"
rm -rf "$APP_DIR/app.old"
if [ -d "$APP_DIR/app" ]; then mv "$APP_DIR/app" "$APP_DIR/app.old"; fi
mv "$APP_DIR/app.new" "$APP_DIR/app"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
echo "[ok] 已解包到 $APP_DIR/app"

# ---------------------------------------------------------------- 5. 依赖
log "5/8 npm ci"
sudo -u "$APP_USER" -H bash -c "cd '$APP_DIR/app' && npm ci --omit=dev --no-audit --no-fund --registry=https://registry.npmmirror.com" 2>&1 | tail -5
echo "[ok] 依赖已安装"

# ---------------------------------------------------------------- 6. systemd
log "6/8 systemd 服务 $SERVICE"
cat > "/etc/systemd/system/$SERVICE.service" <<UNIT
[Unit]
Description=Land Enclosure API (圈地运动服务端)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_DIR/app
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=$APP_PORT
Environment=DATA_FILE=$DATA_DIR/db.json
Environment=ALLOW_DEV_AUTH=$ALLOW_DEV_AUTH
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=3
LimitNOFILE=65535
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$DATA_DIR
StandardOutput=journal
StandardError=journal
SyslogIdentifier=$SERVICE

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null
systemctl restart "$SERVICE"
echo "[ok] 已注册并启动"

# ---------------------------------------------------------------- 7. nginx
log "7/8 nginx 反向代理"
if [ ! -f /etc/nginx/nginx.conf.orig ]; then
  cp -a /etc/nginx/nginx.conf /etc/nginx/nginx.conf.orig
  echo "[ok] 已备份 nginx.conf.orig"
fi
cat > /etc/nginx/nginx.conf <<'NGINX'
user nginx;
worker_processes auto;
error_log /var/log/nginx/error.log warn;
pid /run/nginx.pid;

events {
    worker_connections 4096;
}

http {
    include       /etc/nginx/mime.types;
    default_type  application/octet-stream;
    log_format  main  '$remote_addr - $remote_user [$time_local] "$request" '
                      '$status $body_bytes_sent "$http_referer" '
                      '"$http_user_agent" rt=$request_time';
    access_log  /var/log/nginx/access.log  main;
    sendfile        on;
    tcp_nopush      on;
    keepalive_timeout  65;
    server_tokens   off;
    gzip            on;
    gzip_types      application/json text/plain;

    include /etc/nginx/conf.d/*.conf;
}
NGINX
cat > /etc/nginx/conf.d/land-enclosure.conf <<NGINX
server {
    listen      80 default_server;
    listen      [::]:80 default_server;
    server_name _;

    client_max_body_size 32m;
    access_log  /var/log/nginx/land-enclosure.access.log main;

    proxy_http_version 1.1;
    proxy_set_header Host              \$host;
    proxy_set_header X-Real-IP         \$remote_addr;
    proxy_set_header X-Forwarded-For   \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_connect_timeout 5s;
    proxy_read_timeout    60s;

    location /v1/ {
        proxy_pass http://127.0.0.1:$APP_PORT;
    }

    location = / {
        default_type application/json;
        return 200 '{"service":"land-enclosure","status":"ok","api":"/v1"}';
    }

    location = /health {
        proxy_pass http://127.0.0.1:$APP_PORT/v1/health;
    }

    location / {
        default_type application/json;
        return 404 '{"error":{"code":"NOT_FOUND","message":"接口不存在"}}';
    }
}
NGINX
nginx -t 2>&1
systemctl enable nginx >/dev/null
systemctl restart nginx
echo "[ok] nginx 已启动，监听 80"

# ---------------------------------------------------------------- 7.5 每日备份
log "7.5/8 每日快照备份"
cat > /usr/local/bin/land-enclosure-backup.sh <<'BACKUP'
#!/usr/bin/env bash
# 把 db.json 压缩快照到 /var/lib/land-enclosure/backups，保留 14 天。
# 快照写入是原子 rename，所以任何时刻 cp 都是完整文件。
set -euo pipefail
SRC=/var/lib/land-enclosure/db.json
DEST=/var/lib/land-enclosure/backups
KEEP_DAYS=14
[ -f "$SRC" ] || exit 0
install -d -o lim -g lim -m 0750 "$DEST"
STAMP="$(date +%Y%m%d-%H%M%S)"
TMP="$DEST/.db-$STAMP.json.gz.tmp"
gzip -c "$SRC" > "$TMP"
chown lim:lim "$TMP"
mv "$TMP" "$DEST/db-$STAMP.json.gz"
find "$DEST" -maxdepth 1 -type f -name 'db-*.json.gz' -mtime +"$KEEP_DAYS" -delete
BACKUP
chmod 0755 /usr/local/bin/land-enclosure-backup.sh

cat > /etc/systemd/system/land-enclosure-backup.service <<'UNIT'
[Unit]
Description=Backup Land Enclosure JSON snapshot
After=land-enclosure.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/land-enclosure-backup.sh
UNIT

cat > /etc/systemd/system/land-enclosure-backup.timer <<'UNIT'
[Unit]
Description=Daily backup of Land Enclosure JSON snapshot

[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true
RandomizedDelaySec=300

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now land-enclosure-backup.timer >/dev/null
systemctl start land-enclosure-backup.service
echo "[ok] 已启用每日 03:30 备份，保留 14 天"

# ---------------------------------------------------------------- 8. 本机自检
log "8/8 自检"
if systemctl is-active firewalld >/dev/null 2>&1; then
  firewall-cmd --permanent --add-service=http >/dev/null
  firewall-cmd --reload >/dev/null
  echo "[ok] firewalld 已放行 http"
else
  echo "[skip] firewalld 未启用"
fi

for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$APP_PORT/v1/health" >/dev/null 2>&1; then break; fi
  sleep 1
done
echo "app  -> $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$APP_PORT/v1/health") direct :$APP_PORT"
echo "nginx-> $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1/v1/health) via :80"
echo "dev auth enabled: $ALLOW_DEV_AUTH"

log "完成"
