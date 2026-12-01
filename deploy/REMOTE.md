# 服务器部署（120.25.102.120）

线上入口：`http://120.25.102.120/v1`（nginx 80 端口反代到本机服务端）。

2026-12-02 已通过 `deploy/prod/deploy.ps1` 发布带华为验签的版本（含 PS256 修复），
线上 `POST /v1/auth/huawei` 已拒绝未签名 idToken。以下是手动发布/回滚备选步骤。

## 发布包

`deploy/artifacts/land-enclosure-server-20261202.zip`，内容：

```
src/                 服务端源码（含新增的 huawei.js）
package.json
package-lock.json
README.md
```

不包含 `node_modules/`、`data/`、`test/`；依赖在服务器上 `npm ci --omit=dev` 安装。

## 1. 上传

```powershell
scp deploy\artifacts\land-enclosure-server-20261202.zip root@120.25.102.120:/tmp/
```

## 2. 服务器上替换并重启

```bash
ssh root@120.25.102.120

# 进入线上服务端目录（按实际部署路径修改）
cd /opt/land-enclosure/code/server
cp -a src "src.bak-$(date +%Y%m%d-%H%M%S)"

rm -rf /tmp/le-release && mkdir -p /tmp/le-release
unzip -o /tmp/land-enclosure-server-20261202.zip -d /tmp/le-release
cp -a /tmp/le-release/src/. src/
cp /tmp/le-release/package.json package.json
cp /tmp/le-release/package-lock.json package-lock.json

npm ci --omit=dev

# 如果是 systemd，按实际服务名重启；否则用你的进程管理方式
systemctl restart land-enclosure
curl -s http://127.0.0.1:8787/v1/health
```

环境变量（systemd 的 `Environment=`、`.env` 或启动脚本）：

```ini
HOST=127.0.0.1
PORT=8787
DATA_FILE=/var/lib/land-enclosure/db.json
# 生产不要设置 ALLOW_DEV_AUTH=1
HUAWEI_CLIENT_ID=6917623325908891395
# 建议配置：AGC -> OAuth 2.0 客户端 -> Client Secret
HUAWEI_CLIENT_SECRET=<AGC OAuth 2.0 Client Secret>
# 可选
HUAWEI_ISSUER=https://accounts.huawei.com
HUAWEI_JWKS_URI=https://oauth-login.cloud.huawei.com/oauth2/v3/certs
HUAWEI_TOKEN_ENDPOINT=https://oauth-login.cloud.huawei.com/oauth2/v3/token
```

- 配置了 `HUAWEI_CLIENT_SECRET`：服务端先用 authorization code 换 id_token，
  再验签；这是推荐路径。
- 不配置 secret：服务端直接校验客户端 idToken 的 JWKS 签名，并校验
  `iss/aud/exp/sub`；仍比旧版安全，但不核验 code 的归属。
- 服务器必须能访问 `oauth-login.cloud.huawei.com:443`。

## 3. 验证线上确实在验签

用一个 `alg=none`、无签名的 idToken 请求 `/auth/huawei`，新版本应返回
`401 AUTH_FAILED`，旧版本会创建用户并返回 token：

```powershell
$h = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('{"alg":"none","typ":"JWT"}')).TrimEnd('=').Replace('+','-').Replace('/','_')
$p = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('{"sub":"deploy-probe","iss":"https://accounts.huawei.com","aud":"6917623325908891395","exp":4102444800}')).TrimEnd('=').Replace('+','-').Replace('/','_')
$body = @{ code = 'probe'; idToken = "$h.$p.x" } | ConvertTo-Json -Compress
$body | Out-File -Encoding utf8 "$env:TEMP\probe.json"
curl.exe -sS -X POST 'http://120.25.102.120/v1/auth/huawei' -H 'content-type: application/json' --data-binary "@$env:TEMP\probe.json"
```

预期：`{"error":{"code":"AUTH_FAILED",...}}`。

再用 App 的真实华为账号登录一次，应能正常进入地图。

## 4. 回滚

```bash
cd /opt/land-enclosure/code/server
rm -rf src
mv src.bak-YYYYMMDD-HHMMSS src
systemctl restart land-enclosure
```

## 5. HTTPS

2026-12-02 已用 `deploy/prod/setup-https.sh` 配置：

- 域名 `120-25-102-120.sslip.io` -> `120.25.102.120`
- Let's Encrypt ECC 证书，acme.sh 自动续期
- nginx 443 已监听，证书和配置已生效

阿里云 ECS 安全组已放行入方向 TCP 443，`https://120-25-102-120.sslip.io/v1/health`
公网返回 `{"ok":true}`；客户端 `API_BASE` 已切到该地址并重新构建。
