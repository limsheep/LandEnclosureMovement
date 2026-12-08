# 现网部署记录（Alibaba Cloud Linux 3）

当前线上地址：**http://120.25.102.120/v1**

本目录是 `code/server` 的 Linux 现网部署套件：幂等的服务器初始化脚本、本地一键发布脚本、
生产冒烟验收脚本。Windows 局域网联调仍用 `deploy/start.ps1`，两者互不影响。

```
deploy/prod/
├── deploy.ps1      本地：打包 → scp → 远程 provision → 公网验收
├── provision.sh    服务器：建用户、装 Node/nginx、systemd、反向代理、每日备份（幂等）
├── smoke-test.mjs  对已部署地址跑完整业务链路，结束自动注销测试账号
└── README.md
```

## 线上形态

| 项 | 值 |
| --- | --- |
| 服务器 | `120.25.102.120`（`iZwz9cnag0drt7955mv3syZ`），Alibaba Cloud Linux 3，x86_64，2 vCPU / 1.8 GB / 40 GB |
| 对外入口 | nginx `:80` → `127.0.0.1:8787`，`/v1` 路径原样透传 |
| 运行方式 | systemd `land-enclosure.service`，`Restart=always`，开机自启 |
| 运行账号 | `lim`（uid 1000，属 wheel 组），**不是 root** |
| 代码目录 | `/opt/land-enclosure/app`（只读，`ProtectSystem=strict`） |
| 数据文件 | `/var/lib/land-enclosure/db.json`（唯一可写路径 `ReadWritePaths`） |
| 备份 | `land-enclosure-backup.timer` 每日 03:30 压缩快照到 `/var/lib/land-enclosure/backups/`，保留 14 天 |
| 开发登录 | `ALLOW_DEV_AUTH=0`，`POST /v1/auth/dev` 返回 404 |
| Node | v20.20.2（dnf `alinux3-updates`），nginx 1.24.0 |

系统级加固已生效：`NoNewPrivileges`、`PrivateTmp`、`ProtectHome`、`ProtectSystem=strict`，
应用只监听回环地址（`HOST=127.0.0.1`），公网无法直连 8787 绕过反向代理。

## 发布

```powershell
$env:LE_SSH_PASSWORD = '***'    # SSH 登录密码
$env:LIM_PASSWORD    = '***'    # 给服务账号 lim 设置的密码；留空则不改
powershell -ExecutionPolicy Bypass -File deploy\prod\deploy.ps1
```

可选参数：`-HostName`、`-User`、`-Port`、`-SshKey`、`-SkipVerify`、
`-WithDevice`（把真机 UI 冒烟纳入门禁）、`-SkipTests`（仅本地调试，发布不要用）。

> 现网走 HTTPS，验收地址要用 `-Port 443`（脚本对 443 自动改用 `https://`，
> 80/443 都不再拼端口号）。用 `http://…:443` 探测会误报不可达。

脚本做的事：

0. 先跑体验测试门禁 `node test/run-all.mjs --gate`，失败即中止，不打包、不上传。
1. `tar` 打包 `code/server` 的 `src`、`package.json`、`package-lock.json`、`README.md`
   （不带 `node_modules` / `data` / `test`）。
2. `scp` 上传 tar 包、`provision.sh`、一次性密码文件到 `/tmp`。密码只经
   `SSH_ASKPASS` 交给 ssh/scp，不进入命令行、不落仓库。
3. 远程执行 `provision.sh`（幂等：重复执行只补差异），结束后立即删除密码文件。
4. 从公网地址验证 `/v1/health`、`/`，并确认 `/v1/auth/dev` 已关闭。

发布门禁的用例与人工清单见 [`../../test/README.md`](../../test/README.md) 与
[`../../test/cases/RELEASE-CHECKLIST.md`](../../test/cases/RELEASE-CHECKLIST.md)。

`provision.sh` 的步骤：建 `lim` 用户并设密码 → 装 node/npm/nginx → 建目录 →
解包代码（旧版本留作 `app.old`）→ `npm ci --omit=dev`（npmmirror）→ 写 systemd unit →
写 nginx 配置并 `nginx -t` → 启用每日备份 timer → 本机自检。

## HTTPS

已用 `deploy/prod/setup-https.sh` 配置：

- 域名：`120-25-102-120.sslip.io`（sslip.io 把 `120-25-102-120` 解析到 `120.25.102.120`）
- 证书：Let's Encrypt ECC，acme.sh HTTP-01 webroot，自动续期 cron（每天 03:15）
- nginx：`/etc/nginx/conf.d/land-enclosure-ssl.conf` 监听 443，
  `/etc/nginx/conf.d/land-enclosure-acme.conf` 保留 80 端口的 ACME challenge
- 证书目录：`/etc/nginx/ssl/120-25-102-120.sslip.io/`

阿里云 ECS 安全组已放行入方向 TCP 443，公网验证：

```powershell
curl.exe https://120-25-102-120.sslip.io/v1/health
# {"ok":true}
```

客户端 `API_BASE` 已改为 `https://120-25-102-120.sslip.io/v1` 并重新构建安装。

## H5 体验站（战报 / 会员）

静态 H5 由 nginx 直接托管，目录 `/opt/land-enclosure/h5`：

| 页面 | 地址 |
| --- | --- |
| 战报 H5（最新 SIGNAL/BLUEPRINT） | `https://120-25-102-120.sslip.io/h5/battle-report/` |
| 战报分享页 | `https://120-25-102-120.sslip.io/h5/battle-report/share.html` |
| 会员中心 H5 | `https://120-25-102-120.sslip.io/h5/member/` |

nginx `location /h5/` 使用 `alias /opt/land-enclosure/h5/`，`Cache-Control: no-store`，发布后即刷新。
发布方式：打包 `code/h5` 的 `battle-report`、`member` 两个目录，上传解包后 `chown -R lim:lim`。

2026-12-09 已部署并通过 SHA-256 比对：线上 `index.html`、`styles/battle.css`、`src/report.js`、`share.html`
与当前分支完全一致。

## 华为 Client Secret

从 AGC「项目设置 > 常规 > 应用 > OAuth 2.0 客户端」复制 Client Secret，写到：

```
deploy/artifacts/huawei-client-secret.txt
```

然后运行（需要 `$env:LE_SSH_PASSWORD`）：

```powershell
powershell -ExecutionPolicy Bypass -File deploy\prod\set-huawei-secret.ps1
```

脚本会先用一次无效 code 调华为 token 接口做预检：如果返回
`1203 invalid client_secret`，直接退出、不改线上配置（避免把登录打挂）。
预检通过后：

1. 把 secret 上传到 `/root`，安装为 `/etc/land-enclosure/huawei-client-secret`
   （600、属主 `lim:lim`；目录 `750 root:lim`），服务账号 `lim` 可读、其他用户不可读；
2. 写 systemd drop-in `HUAWEI_CLIENT_SECRET_FILE=...`；
3. `daemon-reload` + 重启 `land-enclosure`；
4. 成功后台删除本地 secret 文件（加 `-KeepLocalSecret` 可保留）。

验证服务日志出现：

```
华为登录: Client ID 6917623325908891395，授权码 + ID Token 校验
```

之后 `/auth/huawei` 会先用 authorization code 换 id_token，再做 PS256/RS256 验签。

2026-12-02 已配置并真机验证：`POST /v1/auth/huawei` 返回 200，日志为
`授权码 + ID Token 校验`；secret 文件为 `lim:lim 600`。

## 问题与建议后台

服务端读取 `ADMIN_TOKEN` 或 `ADMIN_TOKEN_FILE`；未配置时后台 API 关闭。
生产已用 [set-admin-token.ps1](set-admin-token.ps1) 安装到
`/etc/land-enclosure/admin-token`（600、`lim:lim`）并通过 systemd drop-in 注入。

- 后台页面：`https://120-25-102-120.sslip.io/v1/admin/ui`
- 令牌文件：`deploy/artifacts/admin-token.txt`（已 gitignore；不要提交/发群）
- 轮换令牌：

```powershell
$env:LE_SSH_PASSWORD='***'
powershell -ExecutionPolicy Bypass -File deploy\prod\set-admin-token.ps1
```

后台支持按状态/类型/关键词筛选，查看内容、版本、设备、应用日志，修改状态/内部备注，删除测试反馈。

### 反馈限流

同一用户每小时最多 30 条（默认值，早期是 5 条）。需要临时放宽**不用重新发版**，
加一个 systemd drop-in 再重启即可，值必须是正整数：

```bash
cat > /etc/systemd/system/land-enclosure.service.d/feedback-rate.conf <<'EOF'
[Service]
Environment=FEEDBACK_RATE_LIMIT=60
EOF
systemctl daemon-reload
systemctl restart land-enclosure
journalctl -u land-enclosure -n 5 --no-pager | grep -E '反馈后台|Started'
```

触发限流时接口返回 `429 FEEDBACK_RATE_LIMIT`，提示里会带出当前上限；
客户端把这条 message 直接显示给用户。

## 版本

- 版本源：仓库根 `version.json`；
- 每次构建执行 `node scripts\version.mjs bump --note "..."`，或直接用
  `scripts\build-device.ps1 -Note "..."`；
- `GET /v1/version` 返回版本与 changelog；
- 客户端「我的」页与反馈页显示版本号。

详见 [VERSIONING.md](../../VERSIONING.md)。

## 验收

```powershell
node deploy\prod\smoke-test.mjs http://120.25.102.120/v1
```

覆盖健康检查、开发登录已关闭、未签名华为 idToken 被拒绝；设置
`$env:SMOKE_HUAWEI_ID_TOKEN` 时继续跑 `/me`、开始运动、批量上传 97 点、
`finish` 结算、领地视野、账本、榜单、通知、`/me` 面积记账、注销清理。
没有真实 idToken 时只做基础检查并跳过业务链路（生产不允许再用 code 摘要建号）。

2026-12-02 的现网验收（历史版本）数据文件清理后为
`{"version":1,"users":{},"tokens":{},"sessions":{},"territories":{},"ledger":[],"notifications":[]}`。

## 运维

```bash
systemctl status land-enclosure          # 运行状态
journalctl -u land-enclosure -f          # 实时日志（journald 负责轮转）
systemctl restart land-enclosure         # 重启（数据在 /var/lib，不丢）
nginx -t && systemctl reload nginx       # 改代理后
systemctl list-timers land-enclosure-backup --all
ls -l /var/lib/land-enclosure/backups    # 每日快照
```

`db.json` 写入是「临时文件 + rename」，任何时刻复制都是完整快照。恢复时停服务、
覆盖 `db.json`、再启动。

## 安全现状与建议

已做：服务以非 root 运行、只监听回环、禁用开发登录、systemd 沙箱、每日备份。

未做，按风险从高到低：

1. **root 仍可密码登录 SSH**（`PermitRootLogin yes`、`PasswordAuthentication yes`）。
   已确认 `lim` 可以用密码登录并 `sudo`，建议确认后再关闭 root 密码登录：
   ```bash
   echo 'PermitRootLogin prohibit-password' > /etc/ssh/sshd_config.d/00-hardening.conf
   sshd -t && systemctl reload sshd
   ```
   公网 + 密码登录很容易被爆破，建议再装 `fail2ban` 或改用密钥。
2. **华为登录已验签**：2026-12-02 已发布 `src/huawei.js`，服务端用 JWKS 校验
   idToken 的 RS256 / PS256 签名，并校验 `iss/aud/exp/sub`；未签名或过期的
   idToken 返回 `401 AUTH_FAILED`。未配置 `HUAWEI_CLIENT_SECRET` 时不会用 code
   换 token；建议在 AGC 取 OAuth 2.0 Client Secret 后加入 systemd 环境变量，
   走授权码 + ID Token 的双重校验。
3. **没有 HTTPS**：裸 IP 无法签证书。有域名后建议前置 Caddy 或 Nginx + Let's Encrypt，
   客户端 `API_BASE` 换成 `https://`。
4. **单机 JSON 快照**：写操作全量序列化，`finish` 靠进程内 mutex 串行，不能水平扩容；
   数据量上来要换 PostgreSQL + PostGIS。

## 客户端接入

鸿蒙客户端的服务地址在 `code/harmony/entry/src/main/ets/services/Config.ets`：

```ts
static readonly API_BASE: string = 'http://120.25.102.120/v1';
static readonly ALLOW_DEV_LOGIN: boolean = false;  // 现网已关闭 dev 登录
```

改完需要重新构建 HAP 才生效。`ALLOW_DEV_LOGIN=true` 在现网会拿到 404，因为服务端
`ALLOW_DEV_AUTH=0`。若只是临时演示，可在服务器上把 unit 里的 `ALLOW_DEV_AUTH` 改成
`1` 后 `systemctl daemon-reload && systemctl restart land-enclosure`，用完改回。
