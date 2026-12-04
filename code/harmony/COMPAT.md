# 兼容性、构建验证与首次构建清单

本工程按 **HarmonyOS 7.0（API 26.0.0）** 编写。

## 1. 已经做到的验证

| 验证 | 结果 |
| --- | --- |
| 服务端规则测试（PRD 13 节 1–12 + P0） | `npm test` 57/57 通过（含华为验签、头像、反馈后台、版本、分页/限流、D9 稳定 id、速度交叉校验、领地命名、通知全部已读、护照、徽记、赛季、悬赏、对手、变化、夺回、赛季奖励） |
| 服务端接口冒烟（登录→开始→上传点→结算→视野→榜单→三层隔离→幂等） | 通过，见 `server/README.md` |
| 客户端 ArkTS 编译（本机 DevEco 6.1.1 自带 API 24 SDK） | **通过**：`CompileArkTS` 成功，`assembleHap` 产出未签名 HAP（约 1.2 MB） |
| 客户端针对 API 26 的编译 | **未执行**：本机没有 API 26 SDK，见第 3 节 |

客户端编译验证的方法（不改交付文件）：

```powershell
powershell -ExecutionPolicy Bypass -File code\tools\verify-build.ps1
```

脚本把 `harmony/` 复制到临时目录，把 `compatibleSdkVersion` / `targetSdkVersion`
临时改成 `6.1.1(24)`，用 DevEco 自带的 hvigor + jbr 跑 `assembleHap`。
API 26 与 API 24 之间本项目使用的 ArkUI / Map Kit / Location Kit 接口没有破坏性变更，
但仍需在 DevEco Studio 26 真机走一遍。

## 2. 版本与构建配置

| 项 | 值 | 说明 |
| --- | --- | --- |
| `compatibleSdkVersion` | `26.0.0` | HarmonyOS 7.0 |
| `targetSdkVersion` | `26.0.0` | 与兼容版本一致 |
| `runtimeOS` | `HarmonyOS` | 不使用 OpenHarmony 或 Android 兼容包 |
| `hvigor modelVersion` | `5.0.0` | 从 DevEco 模板沿用；若 DevEco 26 提示模型版本不匹配，按 IDE 建议改成 `26.0.0`（`hvigor/hvigor-config.json5` 与 `oh-package.json5` 必须同时改） |
| `useNormalizedOHMUrl` | `true` | API 12+ 默认 |

工程结构：`AppScope` + `entry`（Stage 模型，单 HAP）。没有 ohpm 第三方依赖，
Map Kit / Account Kit / Location Kit / Notification Kit / Background Tasks Kit 均由 SDK 提供。

## 3. 首次在 API 26 构建时要确认的点

以下系统接口已在 API 24 的 `.d.ts` 上编译通过，并按真实签名修正过。若 API 26 有差异，
错误会集中在这几个文件，改一处即可：

| 位置 | 用到的接口 | 说明 |
| --- | --- | --- |
| `components/MapCanvas.ets` | `map.MapComponentController.addPolygon/addPolyline/addMarker`、`remove()`、`map.newLatLngBounds(bounds, padding)`、`mapController.getProjection().fromScreenLocation`、`getEventManager().on('polygonClick'/'cameraIdle'/'cameraMoveStart')` | 已在 API 24 编译通过；`newLatLngBounds` 第二参数是像素数 |
| `services/LocationService.ets` | `geoLocationManager.on('locationChange', request, cb)`、`ContinuousLocationRequest`、`UserActivityScenario.NAVIGATION`、`getLastLocation()`（同步）、`backgroundTaskManager.startBackgroundRunning` | 已按 API 24 签名实现；`Location.timeStamp` 是毫秒 |
| `services/NotificationService.ets` | `notificationManager.publish`、`requestEnableNotification`、`wantAgent.getWantAgent` | 通知字段是 `isOngoing` / `isUnremovable`；`WantAgentInfo` 用 `actionType` + `actionFlags`（`wantAgentFlags` 自 API 11 起已废弃） |
| `services/AuthService.ets` | `authentication.HuaweiIDProvider`、`createAuthorizationWithHuaweiIDRequest()`、`AuthenticationController.executeRequest`、响应 `data.authorizationCode` / `data.idToken` | 真实 SDK 的类型是 `response.data.authorizationCode`，没有顶层 `response.code`；`forceAuthorization`（不是 `forceLogin`） |
| `services/ApiClient.ets` | `http.RequestMethod` 只有 OPTIONS/GET/HEAD/POST/PUT/DELETE/TRACE/CONNECT | **没有 PATCH**，昵称走 `POST /me/nickname`；API 26 的 d.ts 里 PATCH 是 `@since 26.0.0`，服务端两种都支持 |
| `services/SyncService.ets` | `connection.createNetConnection()` 实例上的 `on('netAvailable'/'netLost')` + `register()` | 模块级 `connection.on` 不存在 |
| `services/LocalDb.ets` | `relationalStore.getRdbStore`、`RdbPredicates`、`ValuesBucket` | 常规接口 |

## 4. 必须由你在 AGC 配置的内容

1. 在 AppGallery Connect 建应用，包名保持 `com.landenclosure.app`。
2. 打开 **Account Kit**，把 `client_id` 填到 `entry/src/main/module.json5` 的 `metadata.client_id`（当前是 `YOUR_AGC_CLIENT_ID`）。
3. 打开 **Map Kit**，同一个应用下启用；地图需要联网与 `ohos.permission.INTERNET`（已声明）。
4. 配置签名，否则装不上真机。
5. 通知：首次进入应用会调用 `requestEnableNotification`；系统通知被关掉时应用内账本仍然保留（PRD FR-8）。

## 5. 客户端本地配置

`entry/src/main/ets/services/Config.ets`（当前指向已部署服务器）：

```ts
static readonly API_BASE: string = 'https://120-25-102-120.sslip.io/v1';
static readonly ALLOW_DEV_LOGIN: boolean = false;
```

`120-25-102-120.sslip.io` 由 sslip.io 解析到 `120.25.102.120`；nginx 443 使用
Let's Encrypt 证书，80 端口保留 HTTP / ACME。`ALLOW_DEV_LOGIN = false` 时登录页
只显示「使用华为账号登录」。

本机联调可以临时改回：

1. **同一局域网**：`API_BASE` 填电脑的局域网地址（如 `http://192.168.1.20:8787/v1`），
   客户端 `ALLOW_DEV_LOGIN = true`，服务端 `ALLOW_DEV_AUTH=1`。
2. **USB 反向端口转发**：手机与电脑不同网段时，电脑执行
   `hdc rport tcp:8787 tcp:8787`，`API_BASE` 用 `http://127.0.0.1:8787/v1`。
   重新插拔后运行 `deploy\connect-phone.ps1` 恢复；`hdc fport ls` 里能看到
   `[Reverse] tcp:8787 tcp:8787`。

服务端已在 2026-12-02 发布带 `src/huawei.js` 的版本：用 JWKS 校验 idToken 的
RS256 / PS256 签名，并校验 `iss/aud/exp/sub`；未签名或过期的 idToken 返回
`401 AUTH_FAILED`。线上已配置 `HUAWEI_CLIENT_SECRET_FILE`，当前走
**authorization code + ID Token 双重校验**（日志：
`华为登录: Client ID 6917623325908891395，授权码 + ID Token 校验`）。

**华为账号登录和地图都需要 AGC 配置**。真机日志里的两个典型错误：

- Account Kit：`1001502003 Invalid appId parameter`（`client_id` 未配置 / 配错）；
- Map Kit：`checkMapPermission:false`、`The app does not have map permission`，
  对应错误码 `1002600004 应用没有开通地图服务权限`。

必须在 AGC 完成三件事后重新构建：

1. 在应用（包名 `com.landenclosure.app`）下开通 **Account Kit** 和 **Map Kit**。
   也可以从 DevEco 的「File > Project Structure > Signing Configs」点
   「Enable open capabilities」，选择 AGC 应用后勾选 Map Kit。
2. 在「项目设置 > 常规 > 应用」复制 **Client ID**。新建应用的 Client ID 通常与
   APP ID 相同；若不同，把 `module.json5` 里的 `client_id` 换成 Client ID。
3. 确认签名证书 SHA-256 指纹已登记在 AGC（自动签名一般会自动登记）。

注意：重新自动签名会生成新的 Profile，App ID / 证书指纹都会变。以当前
Profile 的 `app-identifier` 为准（本机 2026-12-02 04:04 重新签名后为
`6917623325908891395`，debug 证书 SHA-256 为
`41D6909B7B14AD6DEAF7CDAA6AA4F9E28A9EFB5EB61673F47BC146DC1F531430`）。
在 AGC 开通 Map Kit 时选的应用必须是这个 ID 对应的应用，否则地图仍会报
`checkMapPermission:false` / `The app does not have map permission`。

**每台机器重新自动签名都会换一套证书**（本机 2026-12-04 22:19 自动签名后，
材料在 `~/.ohos/config/default_harmony_bl8BEW….{p12,cer,p7b}`）：

| 项 | 值 |
| --- | --- |
| 证书 SHA-256 | `DF21A3C09F7954579305F85C64F80CAD86F79853EE3A887C1DEC95D218DF3A37` |
| 公钥指纹 SHA-256 | `3A969BAEAA835F8EAB36E8B97F69089815599D3EDF5A81AF0F6113D1AE5AB504` |
| profile app-identifier | `6917623325908891395` |

换证书后**必须**在 AGC「常规 > 应用 > SHA256 证书/公钥指纹」添加公钥指纹，
否则华为账号登录会在授权阶段被拒，报 `1001500001`（指纹校验失败）、
`1001502001` 或 `1001502003`——而地图、请求等其他功能都正常，很容易误判成
登录代码的 bug。签名材料本身不入库（见 `.gitignore`），只有
`build-profile.json5` 里的引用会跟着提交。

`module.json5` 当前用该 App ID 作为 `client_id`；如果 AGC 里 Client ID 与 APP ID
不同，以 AGC 的 Client ID 为准。

**开通 Map Kit 后如果仍报 `checkMapPermission:false`**：设备上的地图服务会缓存
上一次的鉴权结果，清缓存再重开应用即可（2026-12-02 真机验证有效）：

```powershell
hdc shell bm clean -n com.huawei.hms.mapservice -c
hdc shell aa force-stop com.landenclosure.app
hdc shell aa start -b com.landenclosure.app -a EntryAbility
```

恢复后日志应出现 `checkMapPermission:true` 和 `queryTile: success`，地图瓦片正常显示。

## 6. 已知取舍（v1）

1. **领地里的“洞”不单独绘制**：Map Kit 的 `MapPolygon` 只接受一组顶点，不支持内环。
   服务端几何仍保留洞（部分失去时原主可能得到带洞的多边形），客户端只画外环，
   屏幕上的覆盖会比真实领地略大。面积统计与归属正确。
2. **GCJ-02 转换按 PRD 执行**：业务几何 WGS84，绘制前转 GCJ-02（`common/Coord.ets`）。
   如果实测发现 Map Kit 对覆盖物自动做了坐标偏移，只需改 `MapCanvas` 的转换调用。
3. **轨迹重绘**：按 segment 缓存 `MapPolyline`，追加点时用 `setPoints` 原地更新，
   运动页每秒最多刷新一次；只有分段变化时才增删折线。候选环直接用 Tracker 算好的
   `pendingPreview`，不再在 UI 线程重跑 ClosureDetector。
4. **视野查询**：用 `getProjection().fromScreenLocation` 求屏幕四角；拿不到时不发请求。
5. **城市归属**：服务端用内置城市中心表取最近城市（44 个主要城市，>300 km 返回 null），
   不是逆地理编码。生产应换行政区面查询。
6. **服务端存储**：JSON 快照 + 进程内互斥，单实例可用。生产按 PRD 7.1 换 PostGIS `geography`，
   接口不变。
7. **离线冷启动**：`AuthService.restoreSession()` 在无网络时拿不到 `/me`，会清 token 回到登录页
   （与任务约定的“失败清 token”一致，但与“离线也能补传”有冲突，是 v1 取舍）。
8. **进程恢复不保留暂停时长**：`LocalSession` 没有 `pausedTotalMs` 字段，恢复后的总时长
   按墙钟计算，最多把暂停时间算进去。
9. **会话创建阻塞开始**：`Tracker.start()` 会在有网时等待 `POST /sessions`（最长 15 s 超时），
   期间按钮显示「正在开始…」；离线开始要等超时。
10. **定位新鲜度**：地图页在前台每 8 s 拉一次 `getCurrentFix`（用户拖动后暂停自动跟随）；
   运动启动/恢复/回前台用 `getCurrentFix` 补一个点并重新订阅定位，
   `getLastFix` 只在需要即时兜底时使用，避免拿半小时前的缓存坐标。
11. **收口提示**：只对“路径长度已达到 `minLoopPathM`”的更早轨迹点计算距离；
   距离远时给出实际米数，不再把紧邻的上一点误算成“再靠近 1 米”。
10. **默认运动层不跨进程保留**：FR-2 要求“默认运动层是上次离开时的选择”，当前选择只保存在
    `AppStore` 内存中，冷启动回到跑步。补法是在 `AppStore.selectSport()` 里写 preferences、
    启动时读回；不影响领地与统计，v1 先按此交付。

## 7. 真机验收路径（PRD 13 节客户端部分）

1. 华为账号登录 → 定位说明 → 系统授权。
2. 地图选跑步 → 开始 → 允许后台 → 走一圈回到起点 30 m 内 → 结束。
3. 结算页出现「这圈已计入跑步领地」与净增面积；地图上出现自己的领地。
4. 切到骑行 / 步行：领地集合不同，面积分开统计。
5. 后台/锁屏继续记录；杀进程再进应用能接上同一次运动。
6. 另一个账号在同一区域画更大的圈，原账号收到通知；地图归属变化。
7. 断网结束 → 记录显示「领地待确认」→ 恢复网络后自动结算一次。
