# 圈地运动 · 部署

`code/server` 是一个无构建步骤的 Node ESM 服务（Express + `polygon-clipping`），
默认监听 `0.0.0.0`（可用 `HOST` 改，反向代理后面设 `127.0.0.1`），数据落在单个
JSON 快照里。本目录提供 Windows 下可直接运行的启动 / 停止 / 状态脚本、Linux 现网
部署套件，以及联调与上线注意事项。

```
deploy/
├── start.ps1     后台启动 + 等待健康检查 + 打印本机 / 局域网地址
├── stop.ps1      按 PID 停止（校验命令行，避免误杀复用的 PID）
├── status.ps1    进程、健康、数据文件、日志状态
├── run/          server.json（PID / 端口 / 数据文件），运行时生成
├── logs/         每次启动一份 server-<时间戳>.out.log / .err.log
├── prod/         Linux 现网部署：deploy.ps1 / provision.sh / smoke-test.mjs
└── README.md
```

## 现网部署（Linux）

现网跑在 `120.25.102.120`（Alibaba Cloud Linux 3 + systemd + nginx），API 入口是
`https://120-25-102-120.sslip.io/v1`（80 端口保留 HTTP / ACME）。
发布与运维见 [`deploy/prod/README.md`](prod/README.md)：

```powershell
$env:LE_SSH_PASSWORD='***'; $env:LIM_PASSWORD='***'
powershell -ExecutionPolicy Bypass -File deploy\prod\deploy.ps1
```

## 前置条件

- Node.js ≥ 20（本机验证版本 22.12.0）。
- 依赖已安装：`cd code\server; npm.cmd install`。
- 端口默认 `8787`，可用 `-Port` 改。

## 启动

> `start.ps1` 默认先跑体验测试门禁（`node test\run-all.mjs --gate`），失败不会启动。
> 只在本机调试且明确不需要门禁时才加 `-SkipTests`。

```powershell
powershell -ExecutionPolicy Bypass -File deploy\start.ps1
```

启动后输出：

```
Land Enclosure server is running.
  PID:        12345
  Port:       8787
  Data file:  ...\code\server\data\db.json
  Dev login:  enabled (POST /v1/auth/dev)
  Health:     http://127.0.0.1:8787/v1/health
  Local API:  http://127.0.0.1:8787/v1
  LAN API:    http://192.168.3.15:8787/v1
```

参数：

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `-Port` | `8787` | 监听端口 |
| `-DataFile` | `code\server\data\db.json` | JSON 快照路径，父目录自动创建 |
| `-NoDevAuth` | 关闭 | 关闭 `POST /v1/auth/dev`；v1 本地 / 局域网联调默认开启 |
| `-HealthTimeoutSeconds` | `30` | 启动后等待 `/v1/health` 的超时 |
| `-SkipTests` | 关闭 | 跳过体验测试门禁（仅本机调试；发布 / 部署不要用） |

脚本通过 WMI 创建进程，服务不依附于启动它的终端或作业：关闭终端、结束当前
shell 都不会停掉服务。脚本会拒绝重复启动：同一份 `run\server.json` 已指向存活的
node 进程且健康时，直接返回 0；端口被其它进程占用时直接报错。

## 停止 / 查看状态

```powershell
powershell -ExecutionPolicy Bypass -File deploy\status.ps1
powershell -ExecutionPolicy Bypass -File deploy\stop.ps1
```

`status.ps1` 在进程不存在或健康检查失败时退出码为 1，可直接用于监控。
停止只结束 `deploy\start.ps1` 启动的那个 node 进程，保留数据文件。

## 部署后验收

```powershell
node code\tools\verify-service.mjs --base http://127.0.0.1:8787/v1
```

它会检查健康接口、鉴权、开发登录、三层摘要、一次 `too_short` 会话链路，
最后注销临时账号，不会留下测试数据。要求服务端 `ALLOW_DEV_AUTH=1`。

## 体验测试门禁

`/test` 保存了 APP 体验功能的自动化用例与发布清单：

```powershell
node test\run-all.mjs --gate          # 服务端规则 + 客户端逻辑 + 体验链路 + 源码契约 + 用例映射
node test\run-all.mjs --gate --device # 额外跑真机 UI 冒烟（DEV-01~03）
```

发布 / 部署前必须全绿。`deploy\start.ps1` 与 `deploy\prod\deploy.ps1` 已默认接入门禁，
失败会中止启动 / 发布。真机人工项见 `test\cases\RELEASE-CHECKLIST.md`。

规则与完整业务流的离线验收（自起真实进程、临时数据、覆盖结算、通知、账本、
榜单、幂等、重启持久化）：

```powershell
node code\tools\verify-service.mjs
```

## 鸿蒙客户端联调

1. 电脑与手机同一局域网，`start.ps1` 输出的 `LAN API` 就是手机要访问的地址。
2. Windows 防火墙放行 8787（首次启动时若弹出提示请允许专用网络）；没弹提示时
   用管理员 PowerShell 执行：

   ```powershell
   New-NetFirewallRule -DisplayName "Land Enclosure 8787" -Direction Inbound `
     -Protocol TCP -LocalPort 8787 -Action Allow -Profile Private
   ```

3. 修改 `code\harmony\entry\src\main\ets\services\Config.ets`：

   ```ts
   static readonly API_BASE: string = 'http://192.168.3.15:8787/v1';
   static readonly ALLOW_DEV_LOGIN: boolean = true;   // 仅联调构建
   ```

4. 开发登录接口：

   ```powershell
   curl.exe -s -X POST http://127.0.0.1:8787/v1/auth/dev `
     -H "content-type: application/json" -d '{\"nickname\":\"测试跑者\"}'
   ```

## 数据、备份与迁移

- 数据文件默认 `code\server\data\db.json`，写入方式是先写临时文件再 rename。
- 备份：停止服务后复制该文件，或直接复制（快照写入是原子 rename）。
- 重置：停止服务，删除 `data\db.json`（或首次启动会自动创建），再启动。
- 换机器：复制 `deploy\` 与 `code\server\`（含 `data\db.json`），重新 `npm.cmd install`。

## 生产注意事项

当前实现定位是 v1 单机部署、规则验收与真机联调，不是高可用生产形态：

1. **单进程串行**：同一运动层的 `finish` 用进程内 mutex 串行化，多实例部署会失去
   提交顺序保证。生产应换 PostgreSQL + PostGIS，用事务 / 行锁裁决。
2. **JSON 全量快照**：每次写操作全量序列化，数据量大时是瓶颈，也没有空间索引。
3. **关闭开发登录**：公网部署必须 `-NoDevAuth`；`POST /v1/auth/dev` 每次都会建新用户。
4. **华为登录不验签**：v1 的 `/auth/huawei` 只解码 JWT payload（见 `code/server/README.md`），
   生产必须调用华为 Account Kit 校验 `code` / `idToken` 的签名、有效期与 audience。
5. **HTTPS / 反向代理**：客户端正式环境走 `https://`，建议在 8787 前放 Nginx 或
   Caddy 终止 TLS，并保持 `/v1` 路径不变。
6. **日志**：直接写 `deploy\logs\`，未做轮转；长期运行请接入系统日志或定时清理。

Linux 上等价的环境变量启动方式：

```bash
cd code/server
PORT=8787 DATA_FILE=/var/lib/land-enclosure/db.json ALLOW_DEV_AUTH=0 node src/server.js
```

可交给 systemd 托管（示例）：

```ini
[Unit]
Description=Land Enclosure API
After=network.target

[Service]
WorkingDirectory=/opt/land-enclosure/code/server
Environment=PORT=8787
Environment=DATA_FILE=/var/lib/land-enclosure/db.json
Environment=ALLOW_DEV_AUTH=0
ExecStart=/usr/bin/node src/server.js
Restart=on-failure
User=landenclosure

[Install]
WantedBy=multi-user.target
```
