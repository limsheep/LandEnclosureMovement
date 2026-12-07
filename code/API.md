# 圈地运动 · 客户端 / 服务端接口契约 v1

本文件是 `/prd/PRD.md` 第 9.3 节的落地版本。客户端（harmony）与服务端（server）都以本文件为准。
规则本身以 PRD 为准；本文件只固定传输层字段名、状态码与错误码。

- 基础路径：`/v1`
- 编码：UTF-8，`Content-Type: application/json`
- 认证：`Authorization: Bearer <sessionToken>`（`POST /auth/huawei` 或 `POST /auth/dev` 换取）
- 几何：GeoJSON，坐标 `[lng, lat]`，坐标系 WGS84。服务端面积用球面大地测量计算。
  **所有领地与结算几何统一返回 `MultiPolygon`**（单块也包一层），客户端只按 MultiPolygon 解析。
- 时间：ISO 8601 UTC 字符串，例如 `2026-12-02T01:39:29.000Z`
- 面积：平方米（number）。距离：米。时长：秒。

## 1. 数据结构

```ts
type Sport = 'run' | 'ride' | 'walk'
type TerritoryResult = 'pending' | 'granted' | 'open' | 'too_short'
                     | 'speed' | 'too_big' | 'too_small' | 'rejected'
// 客户端附加的本地结果（服务端不会返回）：'offline'

interface User {
  id: string
  nickname: string
  shortCode: string        // 6 位数字字母，创建后不变
  avatarUrl: string | null
  createdAt: string
}

interface LayerSummary {
  sport: Sport
  areaM2: number           // 当前领地面积
  territoryCount: number
  gainedTotalM2: number    // 累计获得
  lostTotalM2: number      // 累计失去
  sessionCount: number
  closedCount: number      // 结算结果为 granted 的次数
  distanceM: number
  durationS: number
}

interface MeResponse {
  user: User
  layers: Record<Sport, LayerSummary>   // 三个键都存在
  city: string | null                   // 最大领地中心所在地级市；无领地时取地图中心逆地理，可空
}

interface GeoPoint {
  seq: number
  lat: number
  lng: number
  altitude: number | null
  accuracy: number         // 水平精度，米
  speed: number            // m/s，可为 0
  t: string                // 采样时间
}

interface Territory {
  id: string
  sport: Sport
  owner: User
  areaM2: number
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon
  acquiredAt: string       // 最近一次成为主人的时间
  updatedAt: string
}

interface SessionSummary {
  id: string
  sport: Sport
  status: 'active' | 'finished'
  startedAt: string
  endedAt: string | null
  distanceM: number
  durationS: number
  movingDurationS: number
  avgPaceSecPerKm: number | null   // 跑步 / 步行
  avgSpeedKmh: number | null       // 骑行
  result: TerritoryResult
  netGainM2: number
  gainedFromOthersM2: number
  grantedAreaM2: number
  reason: string | null            // 未发放时的中文短句
  pendingSync?: boolean            // 仅客户端本地状态：已结束但还没拿到服务端结果
}

interface FinishResponse {
  session: SessionSummary
  result: TerritoryResult
  grantedAreaM2: number
  netGainM2: number
  gainedFromOthersM2: number
  transferredWholeCount: number
  layerTotalM2: number
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | null  // 本次 G（发放时）
  reason: string | null
}

interface LedgerEntry {
  id: string
  sport: Sport
  event: 'gain' | 'partial_lost' | 'whole_lost' | 'merge' | 'abandon'
  areaM2: number
  counterPartyNickname: string | null
  sessionId: string | null
  occurredAt: string
}

interface NotificationItem {
  id: string
  sport: Sport
  event: 'partial_lost' | 'whole_lost'
  areaM2: number
  counterPartyNickname: string
  territoryId: string | null
  bbox: [number, number, number, number] | null  // minLng,minLat,maxLng,maxLat
  read: boolean
  occurredAt: string
}

interface LeaderboardEntry {
  rank: number
  user: User
  areaM2: number
}

interface LeaderboardResponse {
  sport: Sport
  scope: 'city' | 'national'
  city: string | null
  entries: LeaderboardEntry[]      // 前 100
  me: LeaderboardEntry | null
}
```

## 2. 端点

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| POST | `/auth/huawei` | `{ code, idToken?, nickname?, avatarUrl? }`；服务端验签（配置 client secret 时先用 code 换 token） | `{ token, user }` |
| POST | `/auth/dev` | `{ nickname? }`（仅 `ALLOW_DEV_AUTH=1`） | `{ token, user }` |
| POST | `/auth/logout` | — | `204` |
| GET | `/me` | — | `MeResponse` |
| PATCH | `/me` | `{ nickname }` 2–16 字符 | `{ user }` |
| POST | `/me/nickname` | `{ nickname }` 2–16 字符 | `{ user }`（HarmonyOS 兼容别名，见下） |
| POST | `/me/avatar` | `{ data: base64, mimeType: image/jpeg\|png\|webp }`，原图 ≤ 2 MB | `{ user }`，`user.avatarUrl` 为公开地址 |
| GET | `/avatars/{name}` | — | 头像图片字节（公开，带 immutable 缓存） |
| DELETE | `/me` | — | `204`（注销：删领地/轨迹/账本/榜单/头像，范围变无主） |
| POST | `/sessions` | `{ sport }` | `{ session: SessionSummary }` |
| GET | `/sessions?limit=50&before=ISO&sport=run` | 按开始时间倒序分页，`sport` 可选（run/ride/walk） | `{ sessions, hasMore, nextBefore }` |
| GET | `/sessions/{id}` | — | `{ session, points: GeoPoint[] }`（仅本人） |
| POST | `/sessions/{id}/points` | `{ startSeq, points }` | `{ accepted, nextSeq }` |
| POST | `/sessions/{id}/pause` | — | `{ session }` |
| POST | `/sessions/{id}/resume` | — | `{ session }` |
| POST | `/sessions/{id}/finish` | `{ endedAt, points? }` | `FinishResponse`（幂等） |
| DELETE | `/sessions/{id}` | — | `204`（不改地图） |
| GET | `/territories?sport&bbox&zoom` | `bbox=minLng,minLat,maxLng,maxLat`，`zoom` 数字 | `{ territories, truncated }` |
| GET | `/territories/{id}` | — | `{ territory }`（含 `lineageId` / `name` / `revision` / `lineageEvents`） |
| POST | `/territories/{id}/name` | `{ name }` 2–8 字符 | `{ territory }`；owner only；7 天冷却 `RENAME_COOLDOWN` |
| POST | `/territories/{id}/emblem` | `{ emblem }` | `{ territory }`；owner only；印章不足 `EMBLEM_LOCKED` |
| DELETE | `/territories/{id}` | — | `204`（放弃自己的领地） |
| GET | `/ledger?sport&limit` | — | `{ entries }` |
| GET | `/leaderboard?sport&scope&city` | `scope=city\|national` | `LeaderboardResponse` |
| GET | `/notifications?limit` | — | `{ notifications, unread }` |
| POST | `/notifications/read-all` | — | `{ read, unread: 0 }` |
| POST | `/notifications/{id}/read` | — | `204` |
| GET | `/version` | — | `{ versionName, versionCode, buildNumber, updatedAt, changelog }` |
| POST | `/feedback` | `{ type, category, content, contact?, appVersion?, versionCode?, platform?, deviceModel?, osVersion?, logText? }` | `{ feedback: { id, status, createdAt } }` |
| GET | `/me/passport` | — | `{ title, earnedCount, total, stamps: [{ id, name, description, earned }] }` |
| GET | `/me/season?sport=run` | — | `{ weekId, startAt, endAt, points, nationalRank, cityRank, milestones }` |
| GET | `/me/bounties?sport=run` | — | `{ dayKey, awarded, bounties: [{ id, title, progress, target, points, completed }] }` |
| POST | `/me/season/reward` | `{ sport, threshold }` | `{ threshold, claimed }`；分不足 `REWARD_LOCKED` |
| GET | `/opponents?sport=run&bbox=...` | 5 km 内公开领地面积前 3 | `{ opponents: [{ user, areaM2, diffM2, bbox }] }` |
| GET | `/changes?sport=run&days=7` | 近 7 天公开变化 | `{ items: [{ type, areaM2, bbox, at, user }] }` |
| GET | `/season/leaderboard?sport=run&scope=city\|national` | — | `{ entries, self }` |
| GET | `/me/feedback` | — | `{ items: [{ id, type, category, content, status, reply, createdAt, updatedAt, hasLogs }] }` |
| GET | `/me/feedback/{id}` | — | `{ feedback: { ..., reply, history, hasLogs } }`（仅本人） |
| GET | `/health` | — | `{ ok: true }` |

管理后台（`ADMIN_TOKEN` 开启；请求头 `x-admin-token`）：

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/admin/ui` | 单文件管理后台页面（公开 HTML，数据接口要 token） |
| GET | `/admin/stats` | 反馈数量统计 |
| GET | `/admin/feedback?status&type&q&limit&offset` | 反馈列表（不返回日志正文） |
| GET | `/admin/feedback/{id}` | 反馈详情（含日志、备注） |
| PATCH | `/admin/feedback/{id}` | `{ status?, reply?, adminNote? }` 更新状态 / 公开答复 / 内部备注 |
| DELETE | `/admin/feedback/{id}` | 删除一条反馈（仅管理后台） |

> **昵称修改**：HarmonyOS 的 `http` 模块没有 PATCH 方法（`RequestMethod` 枚举不含 PATCH），
> 客户端改用 `POST /me/nickname`；两者行为一致，服务端保留 `PATCH /me` 供其它客户端使用。

> **领地身份（D9）**：领地有稳定的 `id` 与 `lineageId`；整块划转只换 `owner`，
> 不换 id；合并选与本次闭合区域相交面积最大的参与领地为存续，保留其
> id/lineageId/name/acquiredAt，`revision+1`，被吸收领地写入 `lineageEvents`。

> **头像上传**：客户端用系统相册选 1 张图，读成 base64 后 `POST /me/avatar`。服务端校验
> MIME + 文件头（JPEG FF D8 FF、PNG 89 50 4E 47、WebP RIFF/WEBP）、原图 ≤ 2 MB，
> 存到 `<数据目录>/avatars/<userId>.<ext>`；`avatarUrl` 带 `?v=<时间戳>` 便于换图后刷新缓存。
> 新图会删除旧格式文件；注销账号会删除头像文件。

> **版号与反馈**：`version.json` 是唯一版本源，`scripts/version.mjs bump` 同步到
> HarmonyOS `app.json5`、客户端 `Version.ets`、服务端 `version.json` 和 CHANGELOG。
> 反馈内容 5–2000 字，日志最多 64 KB；同一用户每小时最多 30 条。`POST /feedback` 可选带
> `images`（最多 3 张，`{data, mimeType}`，mimeType 只支持 jpeg/png/webp，单张解码后 ≤2 MB），
> 服务端落盘到数据目录 `feedback/` 下并在反馈里记 `images`；用户侧接口只返回 `imageCount`，
> 截图由管理员在后台用 `GET /admin/feedback/{id}/image/{index}`（需 `x-admin-token`）查看。
> 反馈日志来自
> 客户端进程内环形缓冲（最近 400 行），提交时脱敏 token/secret/授权码。
> 管理员可在后台写 **公开答复**（`reply`）并改状态；每次状态/答复变化写入
> `history`，用户通过 `/me/feedback`、`/me/feedback/{id}` 查看进展与答复。
> `adminNote` 只给管理员看，用户接口不返回。

### 2.1 视野查询规则

- `zoom < 12`：只返回 `areaM2 >= 50000` 的领地，`simplify=1` 使用简化几何。
- `zoom >= 12`：返回视野内全部领地，单次最多 300 块；超出时 `truncated=true`，客户端提示放大地图。
- 只返回已结算领地，按 `sport` 过滤。进行中的轨迹永不出现在他人视野。

### 2.2 finish 的幂等

同一 `sessionId` 重复提交返回第一次的结果（含 `result`、面积、几何），不重复发放。
服务端保存 `clientSessionId`，客户端断网补传时使用同一会话。

## 3. 错误

```json
{ "error": { "code": "SESSION_ACTIVE", "message": "还有一次运动没有结束" } }
```

| HTTP | code | 场景 |
| --- | --- | --- |
| 400 | `INVALID_ARGUMENT` | 字段缺失、格式错误 |
| 400 | `LOCATION_INVALID` | 点列纬度越界、时间倒序、序号跳变 |
| 401 | `UNAUTHORIZED` | 无 token 或 token 失效 |
| 401 | `AUTH_FAILED` | 华为 idToken / code 校验不通过（签名、aud、iss、过期） |
| 403 | `FORBIDDEN` | 访问他人运动/领地 |
| 404 | `NOT_FOUND` | 会话、领地、通知不存在 |
| 409 | `SESSION_ACTIVE` | 同一账号已有进行中的运动 |
| 409 | `SPORT_LOCKED` | 结束后修改运动层 |
| 422 | `UNPROCESSABLE` | 结算前的其它业务拒绝（当前未使用） |
| 503 | `AUTH_UNAVAILABLE` | 服务端访问华为账号校验接口失败 |

## 4. 客户端本地状态

- 进行中的运动、未上传点、未结算的 `finish` 写入本机数据库（RDB）。
- 本机对 `finish` 的预期结果用 `pending` 展示，服务端返回后覆盖。
- 传输失败不阻塞记录；队列在成功响应前不删除。
- 展示层把“本地已结束、服务端未确认”记为 `pendingSync`，颜色用 `#8A6A2F`。

## 5. 运动层隔离

`sport` 出现于：会话、领地、账本、榜单、统计。任何接口都不得跨层聚合。
同一块地理范围在 run / ride / walk 三层可以有三个不同主人。
