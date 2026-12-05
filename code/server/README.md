# 圈地运动 · 服务端（v1）

「圈地运动」的规则裁决服务。实现 PRD 7.1–7.7、9、11、13 节与
`/code/API.md` 的传输契约：轨迹闭合、速度校验、领地结算、覆盖/整块划转、
账本、通知、城市/全国排行榜。

- 纯 ESM JavaScript（`"type": "module"`），Node 22，无 TypeScript、无构建步骤。
- 依赖只有 `express` 与 `polygon-clipping`。
- 测试用 Node 内置 `node:test` + `node:assert/strict`，`npm test` 直接运行。
- 持久化是 JSON 快照 `data/db.json`（先写临时文件再 rename）。生产应换
  PostgreSQL / PostGIS，见下文。

## 快速开始

```bash
cd code/server
npm install
npm test
ALLOW_DEV_AUTH=1 npm start
```

Windows PowerShell：

```powershell
cd "E:\yang\2026\dsh\LandEnclosureMovement\code\server"
npm.cmd install
npm.cmd test
$env:ALLOW_DEV_AUTH = "1"; npm.cmd start
```

启动后：

- 健康检查：`GET http://127.0.0.1:8787/v1/health` → `{ "ok": true }`
- API 基础路径：`/v1`
- 默认端口：`8787`
- 默认数据文件：`code/server/data/db.json`（首次写入时自动创建目录）

开发登录示例：

```bash
curl -s -X POST http://127.0.0.1:8787/v1/auth/dev \
  -H 'content-type: application/json' \
  -d '{"nickname":"测试跑者"}'
# {"token":"...","user":{"id":"...","nickname":"测试跑者","shortCode":"A1B2C3",...}}
```

后续请求带 `Authorization: Bearer <token>`。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听地址；放在 nginx 后面时设 `127.0.0.1`，只允许本机反代访问 |
| `PORT` | `8787` | 监听端口 |
| `DATA_FILE` | `<server>/data/db.json` | JSON 快照路径；测试用临时文件或内存模式 |
| `ALLOW_DEV_AUTH` | 关闭 | 为 `1` 时开放 `POST /v1/auth/dev`；生产不要开启 |
| `HUAWEI_CLIENT_ID` | `6917623325908891395` | AGC 应用的 Client ID，校验 ID Token 的 `aud` |
| `HUAWEI_CLIENT_SECRET` | 空 | AGC OAuth 2.0 Client Secret；设置后用 authorization code 换 id_token，未设置则只校验客户端 id_token 的 JWKS 签名 |
| `HUAWEI_CLIENT_SECRET_FILE` | 空 | 从文件读 Client Secret（权限 600），适合 systemd；`HUAWEI_CLIENT_SECRET` 优先 |
| `HUAWEI_ISSUER` | `https://accounts.huawei.com` | ID Token 的 `iss` |
| `HUAWEI_JWKS_URI` | `https://oauth-login.cloud.huawei.com/oauth2/v3/certs` | 华为 ID Token 公钥 |
| `HUAWEI_TOKEN_ENDPOINT` | `https://oauth-login.cloud.huawei.com/oauth2/v3/token` | 用 code 换 token 的地址 |
| `HUAWEI_REDIRECT_URI` | 空 | 仅当华为 token 接口要求 redirect_uri 时设置 |
| `FEEDBACK_RATE_LIMIT` | `30` | 同一用户每小时最多几条反馈；测试期可临时调大 |
| `HUAWEI_TIMEOUT_MS` | `8000` | 访问华为接口的超时 |
| `ADMIN_TOKEN` | 空 | 反馈管理后台令牌；空则后台 API 关闭 |
| `ADMIN_TOKEN_FILE` | 空 | 从 600 权限文件读取后台令牌，适合 systemd；`ADMIN_TOKEN` 优先 |

`ALLOW_DEV_AUTH` 不是 `1` 时，`POST /v1/auth/dev` 返回 404 `NOT_FOUND`。

`HUAWEI_CLIENT_SECRET` 建议配置：没有它时仍会验签 id_token 并校验
`iss/aud/exp/sub`，但不会向华为核验 authorization code；配置后会先用 code 换
id_token，再由服务端验签。生产可以用 `HUAWEI_CLIENT_SECRET_FILE` 指向一个
`chmod 600` 的文件，避免 secret 出现在 systemd unit 里。

## 目录与职责

```
package.json
README.md
.gitignore
src/config.js        PRD 7.1 全部常量：三层阈值、速度带、共用常量
src/geo.js           haversine、球面面积（与客户端 Geo.ringAreaM2 同式）、
                     bbox、点环、线段、Douglas-Peucker、union/difference/intersection
src/closure.js       7.3 闭合区域：清洗/切段/抽稀、最早匹配点、收口边、
                     自交拆分、逐环校验、并集、往返尾巴
src/speed.js         7.1 速度带与连续 10 s 超速污染
src/settlement.js    7.4 结算：95% 整块划转、差集碎片、3 m 合并、
                     账本、通知、净增面积、幂等 finish
src/store.js         JSON 快照 + 用户/会话/点/领地/账本/通知/统计
src/points.js        轨迹点校验与批量追加（会话 id + 起始序号幂等）
src/mutex.js         进程内按运动层串行化 finish
src/leaderboard.js   7.6 城市/全国榜
src/city.js          44 个中国主要城市中心，最近城市判定
src/errors.js        稳定错误码与错误体
src/api.js           Express 路由、认证、入参校验
src/server.js        启动入口
test/*.test.js       规则与接口测试
```

## 接口

基础路径 `/v1`，字段名与 `/code/API.md` 一致。完整端点：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/auth/dev` | 开发登录，仅 `ALLOW_DEV_AUTH=1` |
| POST | `/auth/huawei` | 华为登录，`{code,idToken,nickname,avatarUrl}` |
| POST | `/auth/logout` | 退出，删除当前 token |
| GET / PATCH / DELETE | `/me` | 用户、三层摘要、改昵称、注销 |
| POST | `/me/nickname` | 改昵称别名（HarmonyOS 没有 PATCH），与 `PATCH /me` 完全一致 |
| GET | `/version` | 版本号与 changelog（来自 version.json） |
| POST | `/feedback` | 提交问题/建议，可带应用日志与最多 3 张截图（jpeg/png/webp，单张 ≤2 MB）；同一用户每小时最多 30 条 |
| GET | `/me/feedback` | 本人反馈列表与最新公开答复 |
| GET | `/me/feedback/{id}` | 本人反馈详情、状态时间线与公开答复 |
| GET | `/admin/ui` | 单文件反馈管理后台；数据接口需 `x-admin-token` |
| GET/PATCH/DELETE | `/admin/feedback` | 反馈列表 / 状态、公开答复与内部备注 / 删除 |
| POST | `/me/avatar` | 上传头像，`{ data: base64, mimeType }`，原图 ≤ 2 MB |
| GET | `/avatars/{name}` | 公开读取头像文件（immutable 缓存） |
| POST / GET | `/sessions` | 开始运动 / 本人运动列表 |
| GET / DELETE | `/sessions/{id}` | 本人详情（含轨迹）/ 删除记录（不改领地） |
| POST | `/sessions/{id}/points` | 批量追加点，`{startSeq, points}` |
| POST | `/sessions/{id}/pause` / `resume` / `finish` | 暂停 / 继续 / 结束并结算 |
| GET | `/territories?sport&bbox&zoom` | 视野内领地 |
| GET / DELETE | `/territories/{id}` | 领地详情 / 放弃自己的领地 |
| GET | `/ledger?sport&limit` | 本人账本 |
| GET | `/leaderboard?sport&scope&city` | 城市 / 全国榜 |
| GET | `/notifications?limit` | 通知列表与未读数 |
| POST | `/notifications/{id}/read` | 标已读 |
| GET | `/health` | 健康检查（`/v1/health` 与 `/health`） |

`POST /v1/me/nickname` 是 `PATCH /v1/me` 的别名：请求体同为 `{ nickname }`，
2–16 字校验、返回 `{ user }`。原因是 HarmonyOS 的 http 模块 `RequestMethod`
枚举没有 PATCH；服务端保留 PATCH 供其它客户端使用。

头像存 `<数据目录>/avatars/<userId>.<jpg|png|webp>`，上传时校验 MIME 与文件头，
换格式会删旧文件，注销账号会删头像。`avatarUrl` 是绝对地址并带 `?v=<时间戳>`；
`PUBLIC_BASE_URL` 可覆盖生成地址的域名（未设置时用请求的 `X-Forwarded-Proto`/Host）。

错误统一为：

```json
{ "error": { "code": "SESSION_ACTIVE", "message": "还有一次运动没有结束" } }
```

状态码：`400 INVALID_ARGUMENT` / `400 LOCATION_INVALID` / `401 UNAUTHORIZED` /
`403 FORBIDDEN` / `404 NOT_FOUND` / `409 SESSION_ACTIVE`。
`SPORT_LOCKED` 预留给“结束后修改运动层”，v1 没有修改运动层的端点，因此不会返回。

## 规则实现要点

### 闭合（PRD 7.3）

1. 丢弃 `accuracy > 40 m` 的点；与上一保留点距离 `< 4 m` 不新增顶点。
2. 相邻点时间间隔 `> 45 s` 或与上一保留点距离 `> 80 m` 切段；段与段永不拼接。
3. 同一段内，当前点与较早点的距离 `< 该层闭合阈值`，且两点间路径长度
   `≥ max(200, 0.8 × 最短周长)`；取满足条件的最早点。
4. 收口边长度 `< 阈值`；候选环自交时按重复顶点和真交点拆成简单环，分别校验。
5. 每个简单环校验最小周长（面积上下限留到 7.4 对 G 判断，见偏差 2）；
   一次运动所有合格环做 union，面积只算一次。
6. 只有匹配点到当前点之间的路径参与围合，往返尾巴不进入 G。

### 速度（PRD 7.1）

分母只计移动点（上传的 `speed ≥ 0.5 km/h`）。落在该层速度带外的移动点占比
`> 20%`，或连续 10 秒超过该层超速阈值，判定为 `speed`，保存运动、不发放领地。

### 结算（PRD 7.4）

`finish` 顺序固定：

1. 同一会话已经结算 → 返回第一次结果（幂等）。
2. 时长 `< 60 s` → `too_short`。
3. 闭合区域 G 为空 → `open`。
4. 速度校验失败 → `speed`。
5. `G.area > 单次上限` → `too_big`。
6. `G.area < 最小面积` → `too_small`。
7. 覆盖结算（D8：差集组件 ≥1 m² 全部保留给原主；失去面积不得超过实际相交面积 +1%，否则保留全部剩余组件）：
   - 他人领地 T 与 G 相交；`T ∩ G / T ≥ 95%` → 整块 T 划给当前用户，删除原记录；
   - 否则计算 `T − G`，剩余每个 polygon 组件 `≥ 100 m²` 保留给原主，更小的碎片删除变无主；
   - 当前用户在该层与 G 相交、或边界距离 `≤ 3 m` 的领地和 G、整块划转的 T 做并集；
   - 删除参与合并的旧本人领地，写入并集拆分后的 MultiPolygon。
8. 写账本：`gain` / `partial_lost` / `whole_lost` / `merge` / `abandon`；
   领地减少时写通知（含 `bbox`、`territoryId`、对方昵称）。
9. 净增面积 = 结算后本层总面积 − 结算前；从他人获得面积单独累计。

覆盖结算前先用新几何的包围盒排除远处领地，只有 bbox 相交的才做多边形求交；
每次 finish 输出一行 `[settle] <sessionId> points=<n> ms=<duration>`，超过 1 s 标记
`SLOW`，便于判断是否需要扩容。客户端 finish 直接携带全量点（服务端按 seq 幂等补缺），
不再先按 20 点一批串行补传。

同一运动层的 `finish` 由进程内 async mutex 串行化，后提交基于已更新的几何计算。
单账号结算限流：6 次/小时、10 次/24 小时；已结束会话的幂等重放不计入。
结算硬上限 8 秒：超时在写库前返回 `504 SETTLE_TIMEOUT`，记录保留可重试。

2,000 点性能冒烟（内存测试服）：

```bash
node scripts/bench-settle.mjs 10
# p90 123 ms（开发机，目标 ≤1500 ms）
```
速度交叉校验：上报速度明显快于坐标推算的移动点 >20% 时判 `speed`。

记录列表支持云端分页：`GET /v1/sessions?limit=50&before=<ISO>`，返回 `hasMore` 与
`nextBefore`；客户端可用本地缓存合并，换机不再只依赖本机数据库。
注意：这只在单进程内有效，多实例部署必须换数据库锁。

### 几何输出

所有领地几何统一输出 `MultiPolygon`：

```json
{ "type": "MultiPolygon", "coordinates": [[[ [120.15,30.28], ... ]]] }
```

`finish.geometry` 是本次 G（发放时）；`Territory.geometry` 是结算后的领地。
低缩放返回的几何会再做 Douglas-Peucker 简化，`areaM2` 仍是真实面积。

### 视野与榜单

- `zoom < 12`：只返回 `areaM2 ≥ 50,000` 的领地，几何简化。
- `zoom ≥ 12`：返回 bbox 内全部领地，最多 300 块，超出 `truncated=true`。
- 榜单按当前领地面积排序；无领地不进榜，`me=null`。城市取用户在该运动层
  当前最大领地几何中心最近的内置城市。

## 与鸿蒙客户端联调

1. 电脑和手机连同一局域网。
2. 服务端监听 `0.0.0.0:8787`，Windows 防火墙放行 Node 或 8787 端口。
3. 把客户端 `API_BASE` 改成电脑局域网 IP，例如：
   `http://192.168.1.23:8787/v1`（不要用 `127.0.0.1`，手机上那是手机自己）。
4. 开发阶段可开 `ALLOW_DEV_AUTH=1` 用 `/auth/dev` 登录；
   客户端正式登录走 `/auth/huawei`。
5. 几何上传/下发都是 WGS84；华为地图在中国大陆展示 GCJ-02，只在绘制前转换，
   不要把 GCJ-02 写回服务端。
6. 手机时间与电脑时间偏差不要求一致：服务端时长优先按轨迹点时间跨度计算，
   账本时间统一用服务端收到结算的时间。
7. HarmonyOS 的 http 模块没有 PATCH，改昵称请用 `POST /v1/me/nickname`；
   服务端同时保留 `PATCH /v1/me`。

## P0 数据库（2.0）

生产已安装 PostgreSQL 16.16 + PostGIS 3.4，库名 `land_enclosure`。结构与 GiST 索引见
[schema.sql](schema.sql)。JSON 快照一次性迁移：

```bash
node scripts/migrate-pg.mjs /var/lib/land-enclosure/db.json /tmp/land-enclosure-migrate.sql
sudo -u postgres /usr/pgsql-16/bin/psql -d land_enclosure -f /tmp/land-enclosure-migrate.sql
```

双写：设置 `PG_URL` 后，每次 JSON save 会与上一份快照做行级 diff，仅 upsert 变化行，
并删除快照中已不存在的领地/会话/账本/通知/token。diff 仍是内存比较，不是业务脏页标记，
默认主写仍是 JSON。结算已叠加 PG advisory lock。

**PG 主写**：同时设置 `PG_URL` 与 `PG_PRIMARY=1` 时切换为数据库主写：

- 启动先从 PG 回读整份快照（`pg-primary.js`），PG 里没有用户行时回退 `db.json` 并打日志；
  回读异常直接退出，systemd 能看到失败，便于回滚；
- 每次保存先在 PG 事务里落库，提交成功后才写 `db.json` 快照；PG 写失败则整个保存失败，
  接口返回错误，不会出现“界面成功、库里没有”的静默分叉；
- `db.json` 降为迁移/回滚快照，不再是运行时事实来源。

启用前先核对 `scripts/migrate-pg.mjs` 导出的行数与 `db.json` 一致，并复制一份 `db.json` 备份；
回滚只需去掉 `PG_PRIMARY` 并重启，服务会按旧行为读 JSON。

设置 `PG_READ_TERRITORIES=1` 后，`/territories` 视口查询走 PostGIS；设置 `PG_READ_ME=1`
后 `/me` 三层汇总走 PG；`PG_READ_SESSIONS=1` 记录列表/详情；`PG_READ_NOTIFICATIONS=1`
通知；`PG_READ_LEDGER=1` 账本；`PG_READ_LEADERBOARD=1` 全国榜 + 城市榜。护照/徽记/赛季等仍读 JSON。
迁移脚本只完成结构与一次性数据导入。

## JSON 快照与 PostGIS 的生产差异

当前实现适合单机演示、规则测试和 v1 客户端联调：

- 全量 `data/db.json` 保存在内存，每次写操作全量序列化；先写 `*.tmp-*` 再 rename。
- `finish` 只用进程内 mutex 按运动层串行；进程崩溃点、多实例并发下不能保证
  跨进程提交顺序。
- 几何布尔运算在 Node 里用 `polygon-clipping` 做平面经纬度运算，面积用球面公式。
- 数据量大时全量快照会成为瓶颈，也没有空间索引；视野查询在内存里做 bbox 过滤。

生产环境（PRD 7.1）应改为 PostgreSQL + PostGIS：

- 几何列用 `geography(MultiPolygon, 4326)`，面积 `ST_Area`，相交 `ST_Intersects`，
  差集 `ST_Difference`，整块比例用 `ST_Area(ST_Intersection)/ST_Area`。
- 用 GiST 空间索引做视野查询；用数据库事务 + 行锁 / 串行化隔离级别按提交顺序裁决。
- 原始轨迹点可继续按会话批量写入，但 `finish` 的结算与领地更新必须在同一事务。
- 城市归属用行政区面查询，而不是最近城市中心点。

## 行政区划面（2.0）

`districts` 表存 44 城市 486 个区县面（来自 DataV 公开 GeoJSON），GiST 索引；城市榜在
`PG_READ_LEADERBOARD=1` 时优先用 `ST_Contains(geom, point)` 判城市，失败回退中心点。
生成脚本见 `scripts/build-districts.mjs`。

`PG_READ_CITY=1` 时，`/me` 与 `/me/season` 当前用户城市按区县面 `ST_Contains` 判定；
`PG_READ_SEASON=1` 时赛季榜从 `season_scores` 读并同样走区县面；`PG_READ_PASSPORT=1`
时护照/徽记从 PG 读。未命中回退城市中心点/JSON。

## 城市归属的 v1 近似

`src/city.js` 内置 44 个中国主要城市中心，取领地几何中心最近的城市，超过
300 km 返回 `null`。它只能判断地级市级别，不能判断区县、街道；城市边界附近
或远郊可能归到相邻城市。这是 v1 在没有逆地理服务和 PostGIS 时的折中，
README 与代码注释均已标注。

## 华为登录说明

`POST /v1/auth/huawei` 现在做真实校验（`src/huawei.js`）：

1. 客户端传 `code` 和 `idToken`；
2. 配置了 `HUAWEI_CLIENT_SECRET`：先用 `code` 调华为 token 接口换 `id_token`，
   再校验换回来的 token；这样能确认 code 属于本应用；
3. 没有配置 secret：校验客户端上传的 `id_token`：
   - 从 `https://oauth-login.cloud.huawei.com/oauth2/v3/certs` 取 JWKS，
     按 `kid` 选公钥，验 `RS256` / `PS256` 签名；
   - 校验 `iss = https://accounts.huawei.com`、`aud = HUAWEI_CLIENT_ID`、
     `exp` 未过期、`iat` 不在未来、`sub` 非空；
4. 用验签后的 `sub` 作为开放 ID（`huawei:<sub>`），同一华为账号稳定映射到同一用户。

旧实现“只 base64 解码 payload、不验签、用 code 摘要兜底”已删除；没有通过
验签的 idToken 会返回 `401 AUTH_FAILED`，华为接口不可用返回
`503 AUTH_UNAVAILABLE`。

`POST /v1/auth/dev` 每次调用创建一个新用户，仅用于本地联调与测试，不是稳定账号。

## 测试

```bash
npm test
```

测试全部使用杭州附近的合成矩形/折线轨迹（点距 10–20 m，时间 1 s），不依赖网络。
覆盖 PRD 第 13 节规则验收 1–12：

1. 未回到阈值内结束：有记录、三层不变
2. 跑步闭合 ≥ 2,000 m²：只增加跑步层
3. 同区域跑三圈：面积不乘 3
4. 覆盖 < 95%：相交归新用户，其余留原主（断言面积）
5. 覆盖 ≥ 95%：整块划转
6. 自己领地相距 3 m 内合并：一条记录、面积不重复
7. 步行用骑行速度：不发放、记录保留
8. 跑步单次 > 2 km²：不发放
9. 暂停 > 45 s：缺口不成边
10. 同一会话重复 finish：只发放一次
11. 删除运动记录：地图领地不变
12. 放弃领地：无主、原主不自动拿回

另覆盖：8 字形自交拆分、蝴蝶结拆分、精度/抽稀/切段、速度带比例与连续超速、
`zoom<12` 过滤、300 块截断、两个用户先后覆盖同一块、排行榜城市/全国、
JSON 快照重载、注销后历史通知昵称显示“已注销用户”、错误码与权限。

`test/huawei.test.js` 覆盖华为 ID Token 验签：RS256、PS256、JWKS 缓存、
错误签名 / `alg=none` / 错误 `aud` / `iss` / 过期全部拒绝、配置 client secret
时用 code 换 token、华为接口不可用返回 503。`test/avatar.test.js` 覆盖头像上传、
公开读取、换格式清旧图、非法类型/超大文件拒绝、注销删头像。
`test/feedback.test.js` 覆盖版本接口、反馈提交/列表/详情/状态/备注/鉴权/参数校验。
`test/p0.test.js` 覆盖 D8/候选上限常量、D9 稳定 id、云端分页、结算限流与幂等重放。
当前共 **57 个测试**。

测试使用 `node --test --test-concurrency=1`，避免 300 块领地等用例相互抢 CPU。

## 偏差与解释

1. **速度取上传的 `speed` 字段**：`GeoPoint.speed` 是设备定位提供的瞬时速度
   （m/s）。服务端按它判定移动点和速度带，不用坐标反推；`speed=0` 视为静止点，
   不计入分母。坐标距离只用于抽稀、周长、领地和闭合判定。
2. **候选环只校验最小周长，面积上下限在 G 上判断**：PRD 7.3.5 提到“周长、面积
   不在上下限内的环丢弃”，但 7.4.5/7.4.6 又要求 G 超上限返回 `too_big`、低于
   最小面积返回 `too_small`。若在候选环阶段按最小/最大面积丢弃，小圈会变成
   `open`、大圈也会变成 `open`，`too_big` / `too_small` 永远不可达。因此候选环
   只要求周长 ≥ 最短周长、面积 > 0；面积下限/上限统一在 7.4 对 G 判断
   （验收 8 与面积不足用例依赖这一点）。
3. **3 m 合并的几何连接带**：`polygon-clipping` 的 union 不会自动填平 2 m 缝隙。
   为让“合并成一块”在几何上也连通，合并时会在最近边界点之间补一条约 0.7 m 宽的
   细连接带，面积增加通常 < 3 m²。先简化再补带，避免 5 m 简化容差破坏连接带。
4. **时长以轨迹段为准**：客户端离线补传的点可能早于服务端 `startedAt`。服务端
   用各连续段内的时间跨度求和，暂停/丢星造成的 >45 s 缺口不计入；没有点时才回退
   到服务端墙钟。
5. **城市归属用最近城市中心**：v1 没有逆地理/行政区服务，见上节。
6. **`SPORT_LOCKED` 未触发**：v1 契约没有“结束后修改运动层”的端点；会话创建后
   `sport` 不可改，因此只保留错误码语义，不返回该错误。
7. **华为登录已验签**：见上节；没有 `HUAWEI_CLIENT_SECRET` 时用 JWKS 本地验签，
   配置后走 authorization code 换 token 的强校验。服务端需要能访问
   `oauth-login.cloud.huawei.com:443`。
8. **单进程串行**：JSON + 进程内 mutex 只保证单实例按提交顺序结算；生产用 PostGIS
   事务/行锁替代。
