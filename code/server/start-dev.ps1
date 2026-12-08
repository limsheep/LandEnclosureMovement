# 本地联调启动脚本（Windows PowerShell）
# 用法：在 code/server 目录执行 .\start-dev.ps1
#
# ALLOW_DEV_AUTH=1 打开 POST /v1/auth/dev 本地登录，仅用于本机联调。
# 监听 0.0.0.0，手机与电脑在同一局域网时用 http://<电脑IP>:8787/v1。
$env:ALLOW_DEV_AUTH = '1'
$env:PORT = '8787'
$env:ADMIN_TOKEN = 'land-admin-2026'
node src/server.js
