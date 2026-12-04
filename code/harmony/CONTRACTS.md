# HarmonyOS 客户端内部契约

所有页面与服务都遵守本文件的方法签名与数据流。改动签名必须同步改这里。

## 1. 分层

```
pages/          只做 UI 与交互，不直接调 @kit 系统 API
components/     复用组件
services/       业务与系统能力（单例，静态 get()）
common/         纯数据结构、几何、格式化、文案
utils/          日志、事件总线
```

页面刷新数据的固定模式：

1. `aboutToAppear()` 里从 `AppStore.get()` 或服务拉一次快照，写入 `@State`。
2. `EventBus.on(key, handler)` 订阅变化；`aboutToDisappear()` 里 `EventBus.off`。
3. 不要在页面里持有服务内部对象引用。

事件名见 `utils/EventBus.ets` 的 `Events`。

## 2. AppStore（已实现）

`services/AppStore.ets`：登录用户、三层摘要、当前运动层、领地缓存、进行中运动快照、未读数。

```ts
AppStore.get()
  .user / .layers / .city / .selectedSport / .active / .territories / .territoriesTruncated
  .pendingPreview / .focusGeometry
  .setToken() / .applyMe() / .setUser() / .setLayer() / .selectSport()
  .setTerritories() / .setActive() / .setUnread() / .setCity() / .reset()
```

`ActiveWorkout` 由 Tracker 更新：`sessionId, sport, startedAtMs, status('recording'|'paused'), distanceM,
durationS, movingDurationS, pointCount, previewAreaM2, canClose, needCloserM, signalWeak, autoPaused,
lastLat, lastLng, hasFix, closeButSmall`。

## 3. ApiClient

```ts
class ApiClient {
  static get(): ApiClient
  setToken(token: string): void
  async loginHuawei(code: string, idToken: string, nickname: string, avatarUrl: string): Promise<AuthResponse>
  async devLogin(nickname: string): Promise<AuthResponse>
  async me(): Promise<MeResponse>
  async updateNickname(nickname: string): Promise<User>
  async uploadAvatar(data: string, mimeType: string): Promise<User>
  async deleteAccount(): Promise<void>
  async createSession(sport: Sport): Promise<SessionSummary>
  async appendPoints(sessionId: string, startSeq: number, points: TrackPoint[]): Promise<number>
  async pauseSession(sessionId: string): Promise<void>
  async resumeSession(sessionId: string): Promise<void>
  async finishSession(sessionId: string, endedAtIso: string, points: TrackPoint[]): Promise<FinishResponse>
  async deleteSession(sessionId: string): Promise<void>
  async territories(sport: Sport, bbox: number[], zoom: number): Promise<TerritoryListResponse>
  async territory(id: string): Promise<Territory>
  async abandonTerritory(id: string): Promise<void>
  async ledger(sport: Sport): Promise<LedgerEntry[]>
  async leaderboard(sport: Sport, scope: string, city: string): Promise<LeaderboardResponse>
  async notifications(limit: number): Promise<NotificationListResponse>
  async readNotification(id: string): Promise<void>
}
```

`AuthResponse = { token: string; user: User }`、`NotificationListResponse = { notifications: NotificationItem[]; unread: number }`
定义在 `services/ApiModels.ets`。

传输：`@kit.NetworkKit` 的 `http`。超时 15 s。非 2xx 抛 `AppError(code, message, status)`；
网络不可用时抛 `AppError('NETWORK', '网络不可用')`，调用方据此进入离线分支（不要用异常文案直接展示）。

## 4. AuthService

```ts
class AuthService {
  static get(): AuthService
  async restoreSession(): Promise<boolean>          // 读 preferences 的 token → /me
  async loginWithHuawei(context: common.UIAbilityContext): Promise<User>
  async devLogin(nickname: string): Promise<User>
  async refreshMe(): Promise<void>                  // 刷新 AppStore.user / layers
  async updateNickname(nickname: string): Promise<void>
  async updateAvatar(data: string, mimeType: string): Promise<void>
  async logout(): Promise<void>                     // 清 token、AppStore.reset()
  getToken(): string
  isLoggedIn(): boolean
}
```

token 存 `preferences`（`@kit.ArkData`），key `auth.token`。
Account Kit：`@kit.AccountKit` 的 `authentication`，`createAuthorizationWithHuaweiIDRequest()`，
scope 取 `AppConfig.HUAWEI_SCOPES`，把 `code` 与 `idToken` 交给 `POST /auth/huawei`。
用户取消登录抛 `AppError('LOGIN_CANCEL', '需要华为账号才能把领地记到你名下')`。

## 5. LocalDb

表 `local_session`（一行一次运动，点列以 JSON 存储）：

```ts
class LocalSession {
  id: string; serverId: string; userId: string; sport: Sport;
  startedAtMs: number; endedAtMs: number; status: string;   // active | finished
  distanceM: number; durationS: number; movingDurationS: number;
  result: TerritoryResult; netGainM2: number; gainedFromOthersM2: number;
  grantedAreaM2: number; layerTotalM2: number; transferredWholeCount: number;
  reason: string; pendingSync: boolean; pointsJson: string;
  uploadedSeq: number; finishPending: boolean; geometryJson: string; updatedAtMs: number;
}
```

表 `territory_cache`（`sport TEXT PRIMARY KEY`，`payload TEXT`，`updated_at INTEGER`）。

```ts
class LocalDb {
  static get(): LocalDb
  async init(context: common.UIAbilityContext): Promise<void>
  async saveSession(session: LocalSession): Promise<void>       // 插入或更新
  async getSession(id: string): Promise<LocalSession | null>
  async getActiveSession(userId: string): Promise<LocalSession | null>
  async listSessions(userId: string, limit: number): Promise<LocalSession[]>
  async deleteSession(id: string): Promise<void>
  async saveTerritoryCache(sport: Sport, payload: string): Promise<void>
  async getTerritoryCache(sport: Sport): Promise<string | null>
  async wipeUser(userId: string): Promise<void>
}
```

## 6. LocationService

```ts
class GeoFix { lat: number; lng: number; altitude: number | null; accuracy: number; speed: number; timeMs: number }

class LocationService {
  static get(): LocationService
  async hasForegroundPermission(): Promise<boolean>
  async requestForegroundPermission(context: common.UIAbilityContext): Promise<boolean>
  async requestBackgroundPermission(context: common.UIAbilityContext): Promise<boolean>
  async isLocationEnabled(): Promise<boolean>
  async getLastFix(): Promise<GeoFix | null>
  lastKnownFix(): GeoFix | null                                // 内存最近点，不发起请求
  static isUsableFix(fix: GeoFix | null): boolean              // 过滤 0,0 / 越界
  async getFreshFix(maxAgeMs?: number, timeoutMs?: number): Promise<GeoFix | null>
  async getCurrentFix(timeoutMs?: number): Promise<GeoFix | null>  // 单次定位，默认 6s 超时
  async start(onFix: (fix: GeoFix) => void): Promise<void>      // 先 off 旧订阅，再注册 interval 1s
  async stop(): Promise<void>
  async startContinuousTask(context: common.UIAbilityContext): Promise<boolean>  // location 长时任务
  async stopContinuousTask(): Promise<void>
}
```

权限：LOCATION / APPROXIMATELY_LOCATION（前台），LOCATION_IN_BACKGROUND（后台，需与后台说明一起申请）。
长时任务用 `@kit.BackgroundTasksKit` 的 `backgroundTaskManager`，WantAgent 指向 EntryAbility，`route=workout`。

## 7. Tracker（核心）

```ts
class Tracker {
  static get(): Tracker
  isActive(): boolean
  async restoreIfNeeded(): Promise<void>       // 进程被杀后恢复进行中的运动
  onAppForeground(): void                      // 重新订阅 + 抓当前定位补点
  onAppBackground(): void                      // 落盘 + 尝试上传
  currentPoints(): TrackPoint[]                // 运动页增量画线用
  async start(sport: Sport, allowBackground: boolean): Promise<void>
  async pause(auto: boolean): Promise<void>
  async resume(): Promise<void>
  async finish(): Promise<string>              // 返回 local session id，已落盘
  snapshot(): ActiveWorkout
  async discard(): Promise<void>               // 仅调试用
}
```

规则（PRD 7.2 / 7.3）：

- 同一账号只有一次进行中运动；`start` 前若已有，直接返回。
- 采点：精度 > 40 m 丢弃；与上一保留点 < 4 m 不新增顶点；时间间隔 > 45 s 或距离 > 80 m 切段。
- 暂停不采点；跑步与步行静止 90 s 自动暂停；骑行不自动暂停。
- 每个点写入 `LocalSession.pointsJson`（按 10 s / 20 点批量落盘即可），并尝试上传；
  上传按 `uploadedSeq` 断点续传。上传失败不打断记录。
- 用 `ClosureDetector` 计算 `canClose / previewAreaM2 / needCloserM / closeButSmall`，写入 `ActiveWorkout`，
  发 `Events.WORKOUT`。候选环面积 ≥ 最小面积才算 `canClose`；阈值内但面积不足置 `closeButSmall`。
  `needCloserM` 只对路径长度 ≥ `minLoopPathM` 的更早轨迹点计算，不再把紧邻上一点算成 1 m。
- 回前台：重新注册定位订阅，并主动 `getCurrentFix` 补一个点；回后台：立即持久化并尝试上传。
  这样后台被系统挂起/回收后，轨迹能接上，至少不会把内存里的新点丢掉。
- 结束：`finish()` 落盘（`status=finished`、`pendingSync=true`、`finishPending=true`），
  停定位与长时任务，清 `AppStore.active`，然后调用 `SettlementService.submit(localId)`。
- 进程恢复：`restoreIfNeeded()` 读 `getActiveSession(userId)`，载入点列，重算距离与时长，恢复定位订阅。

## 8. SettlementService

```ts
class SettlementService {
  static get(): SettlementService
  async submit(localSessionId: string): Promise<void>   // 尽力提交；失败保持 pending
  async retryPending(): Promise<void>                   // 网络恢复后重试所有 finishPending
}
```

`submit` 步骤：确保 serverId（没有则 createSession）→ 补传剩余点 → `finishSession` →
把结果写回 `LocalSession`（result / 三个面积 / reason / geometryJson / pendingSync=false / finishPending=false）→
刷新 `AppStore`（`AuthService.refreshMe()`、领地缓存失效、`Events.SESSIONS`）。
离线时保持 `pendingSync=true`，不要改 result。
同一个 serverId 重复提交不会重复发放（服务端幂等）。

## 9. SyncService

```ts
class SyncService {
  static get(): SyncService
  start(): void                   // 幂等，注册网络状态监听（@kit.NetworkKit 的 connection）
  async flush(): Promise<void>    // 补传点、重试 finish、刷新 me / 未读数
}
```

网络从无到有时立刻 `flush()`。应用回到前台也 `start()`。

## 10. NotificationService

```ts
class NotificationService {
  static get(): NotificationService
  async init(context: common.UIAbilityContext): Promise<void>
  async requestEnable(): Promise<boolean>
  async showRecording(sport: Sport, durationS: number, distanceM: number, paused: boolean): Promise<void>
  async hideRecording(): Promise<void>
  async showTerritoryLost(item: NotificationItem): Promise<void>
  async refreshUnread(): Promise<void>
}
```

- 录制常驻通知 id 固定，`ongoing=true`，`wantAgent` 带 `route=workout`，点按回到运动中。
- 被覆盖通知用普通通知，`wantAgent` 带 `route=notifications`。
- 权限未开启时 `requestEnable()` 打开系统开关；用户拒绝后应用内账本仍保留。

## 11. TerritoryService / RecordsService

```ts
class TerritoryService {
  static get(): TerritoryService
  async drawCached(sport: Sport): Promise<void>             // 首帧：缓存
  async load(sport: Sport, bbox: number[], zoom: number): Promise<void>
  async detail(id: string): Promise<Territory>
  async abandon(id: string): Promise<void>                  // 成功后清缓存、刷 me
  async refreshMe(): Promise<void>
}

class RecordsService {
  static get(): RecordsService
  async list(limit: number): Promise<LocalSession[]>        // 本地 + 云端按 serverId 合并
  async detail(localId: string): Promise<LocalSession | null> // 云端记录按需补 points
  async delete(localId: string): Promise<void>              // 本地删；有 serverId 时通知服务端删记录（不撤领地）
}
```

## 12. 页面清单与所需状态

| 文件 | 组件 | 说明 |
| --- | --- | --- |
| `pages/LoginPage.ets` | `LoginPage` | 华为账号登录、取消提示、错误提示 |
| `pages/HomePage.ets` | `HomePage` | 底部分段（地图 / 记录 / 我的），内含三个 Tab |
| `pages/MapPage.ets` | `MapPage` | 运动分段、地图、摘要卡、开始/继续按钮、进行中条、领地详情弹层、开始确认、权限说明；首次进入有权限时定位到当前位置，地图右下角有常驻「定位」按钮 |
| `pages/WorkoutPage.ets` | `WorkoutPage` | 全屏运动中：地图轨迹（绿色起点、红色终点，终点跟随最新定位）、收口罗盘、时长距离配速、预计面积、暂停/继续/结束、结束确认 |
| `pages/SettlementPage.ets` | `SettlementPage` | 全屏结算：确认中 / 已发放 / 未发放 / 等待同步；已发放有落印动画；轨迹带绿起/红终标记 |
| `pages/RecordsPage.ets` | `RecordsPage` | 记录列表、空状态、左滑删除 |
| `pages/RecordDetailPage.ets` | `RecordDetailPage` | 记录详情、轨迹（绿起/红终标记）、四格摘要、删除 |
| `pages/MinePage.ets` | `MinePage` | 三层卡片、入口列表（含问题与建议）、编辑昵称、底部版本号 |
| `pages/FeedbackPage.ets` | `FeedbackPage` | 问题/建议、分类、描述、联系方式、附带日志、版本/设备信息、提交成功 |
| `pages/FeedbackHistoryPage.ets` | `FeedbackHistoryPage` | 我的反馈列表、状态、最新答复、刷新 |
| `pages/FeedbackDetailPage.ets` | `FeedbackDetailPage` | 反馈详情、官方答复、状态时间线、版本信息 |
| `pages/LeaderboardPage.ets` | `LeaderboardPage` | 运动分段 + 城市/全国 + 榜单 + 本人行 |
| `pages/NotificationsPage.ets` | `NotificationsPage` | 通知列表、已读、点按回地图 |
| `pages/PrivacyPage.ets` | `PrivacyPage` | 隐私说明静态页 |
| `pages/DeleteAccountPage.ets` | `DeleteAccountPage` | 注销后果与按住 2 秒确认 |

## 11.1 FeedbackService / 版本

```ts
class FeedbackService {
  static get(): FeedbackService
  versionLabel(): string
  deviceLabel(): string
  logLineCount(): number
  logPreview(): string
  async history(): Promise<FeedbackItem[]>
  async detail(id: string): Promise<FeedbackDetail>
  async submit(type: string, category: string, content: string, contact: string,
    includeLogs: boolean): Promise<FeedbackCreated>
}
```

- 用户可见 `status / reply / history`；`adminNote` 仅后台可见，客户端不请求；
- `Logger` 维护最近 400 行进程内日志；`snapshot()` 脱敏 `Bearer` / token / secret / authorizationCode；
- 反馈日志是**快照**，不读取系统 hilog，因此不需要 `READ_LOGS` 权限；
- `common/Version.ets` 由 `scripts/version.mjs` 生成，展示 `AppVersion.NAME/CODE`。

所有页面组件都不是 `@Entry`，只通过 `Index.ets` 的 `navDestination` 压栈；
根页面（登录、三 Tab）直接放在 `Navigation` 内容里。

## 13. 参数与导航

`services/Nav.ets`：

```ts
Nav.params.sessionId / recordId / territoryId / sport / sportProvided / bbox
Nav.push(Nav.RECORD_DETAIL)  // 先填 Nav.params
Nav.pop() / Nav.clearToRoot()
```

通知点按：EntryAbility 把 `route` 写入 AppStorage 并 `EventBus.emit(Events.ROUTE)`；
`Index` 消费后跳到运动中页或通知页。

## 14. ArkTS 约束

- 不用 `any`、不用对象字面量做类型推断；所有对象字面量显式标注接口/类。
- 不用 `Record<K,V>` 做业务模型（用类）。
- 不做跨文件的界面状态共享；统一走 AppStore + EventBus。
- **自定义组件成员不能与 `CustomComponent` 的通用属性方法同名**：`enabled`、`background`、
  `onClick`、`tabIndex`、`width`、`height` 等都会报
  `Property ... is not assignable to the same property in base type 'CustomComponent'`。
  本项目统一用 `isEnabled` / `fillColor` / `onTap` / `currentTab`。
- 昵称修改走 `POST /me/nickname`：HarmonyOS 的 `http.RequestMethod` 没有 PATCH。
- 头像上传：`MinePage` 点头像 → `photoAccessHelper.PhotoViewPicker` 选 1 张图 →
  `fileIo` 读取（≤ 2 MB）→ `util.Base64Helper` 编码 → `POST /me/avatar`；文件头判断
  JPEG/PNG/WebP，服务端会再次校验 magic。
- 所有异步调用 try/catch，错误用 `Logger` 记录，页面展示用户能读懂的短句。
- 不用 `router`（已废弃），导航只走 `Navigation` + `NavPathStack`。
