# 圈地运动 · Android 版

鸿蒙（ArkTS）客户端的 Android 原生重制版：Kotlin + Jetpack Compose，复用同一套 `/v1` 服务端契约（`code/API.md`），数据层、收口判定、轨迹上传与结算流程与鸿蒙版一一对应，地图为自绘 Canvas + OSM 栅格瓦片。

- 包名：`com.landenclosure.android`（AGC 里 `com.landenclosure.app` 已被鸿蒙应用占用，Android 单独用 `.android` 后缀）
- 版本：`2.2.1-android.1`（versionCode 2002101，新增华为账号登录；华为配置见 [HUAWEI-LOGIN.md](HUAWEI-LOGIN.md)）
- minSdk 26 / targetSdk 35
- 产物：`code/android/dist/landenclosure-2.2.1-android.1-release.apk`（签名、默认线上服务端）
  与 `code/android/dist/landenclosure-2.2.1-android.1-debug.apk`（调试包，默认线上服务端）

## 3.0 会员 H5

会员相关界面与鸿蒙共用 `code/h5/member/`，Android 侧通过 `MemberWebScreen` 加载 `file:///android_asset/index.html`。Gradle 已把该目录加入 `assets`，H5 用 URL 上的 `token` + `api` 直接调 `/v1/member`，不需要额外 JS bridge；服务端已为 WebView 开启 CORS。

入口：`我的 → 会员与作品`。正式包仍需接华为 IAP 收银台；当前 `purchase.start` 在 Android 上返回 `IAP_UNAVAILABLE`，不会假扣款。

## 构建

要求：

- JDK **17**（必须完整 JDK，含 `jlink`；DevEco Studio 自带 JBR 是裁剪运行时，构建会卡在 `JdkImageTransform`）
- Android SDK：platforms;android-35、build-tools;35.0.0、platform-tools
- Gradle 8.7+（仓库已带 wrapper，默认走腾讯镜像下载 8.13）

```powershell
$env:JAVA_HOME   = 'C:\path\to\jdk-17'
$env:ANDROID_HOME = 'C:\path\to\android-sdk'   # 或写 local.properties 的 sdk.dir
cd code\android
.\gradlew.bat :app:assembleDebug
```

产物：`app/build/outputs/apk/debug/app-debug.apk`。

可用 `-PapiBase=http://10.0.2.2:8080/v1` 覆盖内置服务端地址（写入 `BuildConfig.API_BASE`），无需改代码即可产出联调包。

本机（E 盘工具链）实测命令：

```powershell
$env:JAVA_HOME='E:\jdk\temurin17\jdk-17.0.21.1+2'
$env:ANDROID_HOME='E:\android-sdk'
$env:GRADLE_USER_HOME='E:\gradle\home'
& 'E:\gradle\gradle-8.13\bin\gradle.bat' -p 'E:\2026\dsh\LandEnclosureMovement\code\android' :app:assembleDebug --console=plain
```

安装：`adb install -r app-debug.apk`（需真机或已建 AVD）。

## 本地联调

生产环境关闭了开发登录（`POST /v1/auth/dev` 返回 `NOT_FOUND / 开发登录未开启`），本地联调需要自己起服务端：

```powershell
cd code\server
npm install
$env:ALLOW_DEV_AUTH='1'
$env:PORT='8080'
node src/server.js     # 依赖见 src/server.js：PORT / DATA_FILE / PG_* / PUBLIC_BASE_URL
```

然后在 App 登录页点「服务器」把地址改成电脑的局域网地址（如 `http://192.168.1.20:8080/v1`），保存后点「本地体验登录」。模拟器访问宿主机用 `http://10.0.2.2:8080/v1`。App 默认地址是线上 `https://120-25-102-120.sslip.io/v1`，可在登录页随时改回。

华为账号登录已接入 HMS Account Kit：登录页主按钮「华为账号登录」，服务端走 `/v1/auth/huawei` 校验（id_token JWKS 或 code 换 token）。**还需要在 AGC 里为 Android 应用做一次性注册**（包名 + 签名 SHA-256 + 下载 `agconnect-services.json`），完整步骤与错误码见 [HUAWEI-LOGIN.md](HUAWEI-LOGIN.md)。没有配置 AGC 时按钮会给出中文提示，不影响「本地体验登录」。没有 HMS Core 的机型（荣耀 100、小米 15）会自动改走应用内 WebView 的网页 OAuth。

### 反馈写到哪个后台

App 的「意见反馈」写到**当前 API_BASE 指向的那台服务端**，两套库互不相通：

| 构建 | API_BASE | 反馈落库 | 后台 |
| --- | --- | --- | --- |
| `-PapiBase=http://<内网IP>:8080/v1` | 本地服务 | `code/server/data/db.json` | `http://<内网IP>:8080/v1/admin/ui`（需 `ADMIN_TOKEN`）|
| 默认（不带 `-PapiBase`） | 线上 | 服务器 `/var/lib/land-enclosure/db.json` | `https://120-25-102-120.sslip.io/v1/admin/ui` |

用局域网包提交的反馈不会出现在线上后台，这是最常被误判成「反馈没提交成功」的原因。

## 发布签名

`keystore.properties`（不入库）存在时 `assembleRelease` 自动用 `keystore/land-release.jks` 签名：

```powershell
$env:JAVA_HOME='E:\jdk\temurin17\jdk-17.0.21.1+2'
& 'E:\gradle\gradle-8.13\bin\gradle.bat' -p 'E:\2026\dsh\LandEnclosureMovement\code\android' :app:assembleRelease
```

- 证书 SHA-256：`B2:2A:25:20:5C:F2:E0:24:32:D1:A7:6A:3E:93:4B:29:BC:AE:0D:0C:E7:2E:5F:E1:3F:28:D5:8C:92:CA:4C:A6`
- 上架/升级必须沿用同一 keystore，请离线备份 `keystore/land-release.jks` 与口令。

## 功能范围

已完成（与鸿蒙版对齐）：

- 三层领地（跑步 / 骑行 / 步行）互相隔离，分段切换
- 自绘地图：领地填充/描边、轨迹、定位、比例尺、OSM 归属、点选领地弹层、图例
- 记录：前台定位服务、采点过滤（精度 >40m 丢弃、<4m 稀疏、>45s 或 >80m 断段）、实时距离/用时/均速、暂停/继续、断网重试、进程重启恢复
- 收口判定：球面面积 + 回看 3000 点找闭合点，提示「还差 X 米 / 已围合 / 面积不足」
- 结算：服务端裁决，展示待结算/已发放/公开/太短/超速/过大/过小/拒绝，净增、从他人获得、接收整块、落印动画
- 记录列表 + 详情（轨迹、指标、删除）
- 我的：三层面积、总里程、收口次数；排行榜（全市/全国）、通知（未读、全部已读）、领地护照、赛季与悬赏、意见反馈（列表/详情/提交）、设置（主题风格/明暗/地图标签/边界变化/触感/减少动效/服务器地址）、隐私、关于、注销账号
- 主题：玻璃/陶土/系统三套 × 浅色/深色，字阶与间距沿用 `design/tokens/2.2.json`

未做：

- 华为 Map Kit（Android 无此能力，地图已改为自绘 + OSM 瓦片）
- 华为账号登录的 AGC 注册（代码与构建已就绪，需在 AGC 填包名与签名、下载 `agconnect-services.json`，见 [HUAWEI-LOGIN.md](HUAWEI-LOGIN.md)）
- 微信登录（鸿蒙版同样挂起）
- 上架资料：AppGallery 隐私政策 URL、数据安全表、应用截图（代码侧 release 签名与版本号已就绪）

## 代码结构

```
code/android/app/src/main/kotlin/com/landenclosure/app/
├── LandApp.kt / MainActivity.kt        # Application 装配、入口
├── data/                               # 与鸿蒙 services/ 对应
│   ├── Models.kt                       # 与服务端 JSON 对齐的 @Serializable 模型
│   ├── ApiClient.kt                    # /v1 全部端点、Bearer、错误映射
│   ├── SettingsStore.kt                # DataStore：token、baseUrl、主题、开关
│   ├── AppState.kt                     # 登录态、me、领地请求、未读数、结算展示
│   ├── Geo.kt                          # haversine / 球面面积 / 墨卡托 / 格式化
│   ├── Closure.kt                      # 收口判定与运动参数（对应 common/Closure.ets）
│   ├── LocationEngine.kt               # LocationManager 定位流
│   ├── WorkoutEngine.kt                # 记录状态机、采点过滤、批量上传、落盘恢复
│   ├── WorkoutService.kt               # 前台定位服务与通知
│   └── Format.kt                       # 服务端 ISO 时间的展示格式
├── ui/theme/                           # ThemeTokens（6 套）、字阶、LandTheme
├── ui/components/Common.kt             # 玻璃卡、按钮、分段、弹层、对话框等
├── ui/map/MapCanvas.kt                 # 自绘地图与瓦片缓存
├── ui/Root.kt / ui/MainNav.kt          # 启动分流、Navigation 路由
└── ui/screens/                         # 15 个页面
```

## 与鸿蒙版的已知差异

- 地图：自绘 Canvas + 栅格瓦片（无需 API key），缩放级别 10–18。瓦片源按顺序回退：`tile.openstreetmap.de` → `a.tile.openstreetmap.fr/osmfr` → Esri 浅灰底图；OSM 官方域在国内不可达，故不放在首选。深色模式沿用同一底图并由界面叠色压暗。自己的领地在跑步/骑行/步行层分别用对应运动色填充描边，初始缩放 15（领地很小的新用户也能看清）。
- 动效：Compose 实现，保留落印、卡片弹性、定位脉冲等关键动效，并支持系统「减少动效」
- 后台定位：Android 前台服务 + `location` 类型，通知栏常驻；需授予「始终允许」才能在后台持续记录
- 数据：完全走服务端，无鸿蒙版本地 RDB 的历史缓存；进行中运动落盘在 `filesDir/workout_active.json`
- 云测接口：与鸿蒙版**共用同一套**。两端 `API_BASE` 默认值都是 `https://120-25-102-120.sslip.io/v1`
  （鸿蒙 `code/harmony/entry/src/main/ets/services/Config.ets` 的 `API_BASE`，Android `app/build.gradle.kts` 的 `apiBase`），
  用户、领地、会话、账本、通知、排行榜、反馈都写在同一个库，不存在分端数据。
  安卓端未实现的只是鸿蒙独有的三个读接口：`GET /me/city/stamps`、`GET /me/city/weekly`、`GET /me/lost`
  （城市印章 / 城市周报 / 失去记录页）；`GET /opponents` 安卓已有客户端方法但尚未接入对手雷达界面。

## 2026-12-07 反馈的 7 个问题

| # | 问题 | 处理 |
| --- | --- | --- |
| 1 | 地块弹层缺编年史/战报 | `TerritorySheet` 补「编年史」最近 3 条与两个入口；新增 `ChronicleScreen`、`BattleReportScreen`（路由 `territory/{id}/chronicle`、`territory/{id}/battle`）。顺带修了 `GET /territories/{id}` 返回 `{ territory }` 而客户端按裸对象解析、导致详情全部为 0 的问题（`TerritoryEnvelope`） |
| 2 | 赛季数据不可用 | 服务端返回 `milestones: number[]` + `claimedRewards: number[]`，安卓 `SeasonResponse` 改成同形状；里程碑列表与已领奖励按阈值计算 |
| 3 | 步行记录混进跑步/骑行 | `GET /sessions` 新增 `sport` 过滤（`store.js`、`pg-read.js`、`api.js`、`API.md`），记录页按当前分段请求 |
| 4 | 起点/当前位置图标 | 起点改为空心环 + 中心点（无方向）；当前位置按朝向画箭头，`bearing` 不可用时用相邻两点推算（模拟器/部分机型不回报 bearing） |
| 5 | 拖动地图瓦片加载慢 | `TileStore` 重写：失败负缓存（30s 起指数退避、上限 5min）、并发上限 6、磁盘缓存 96MB、LRU 520 |
| 6 | 运动页无法退出 | 顶部「收起」+ `BackHandler` 收起；主页/记录/我的底部出现「跑步记录中 · 距离 · 时长」胶囊，点击回到记录页；退出弹层也提供「收起，继续记录」 |
| 7 | 运动中地图无法缩放 | 只有首次定位把缩放设为 16.5，后续跟随只平移不改 zoom；用户一拖动即 `follow=false`，不再强行回中 |

验证：模拟器（Android 15 x86_64）上逐条复现并截图——`fix-09/10/11-records-*.png`（分层记录）、`fix-17-sheet.png` + `fix-21-chronicle-ok.png` + `fix-22-battle.png`（编年史/战报）、`fix-23-season.png`（赛季）、`fix-27-crop.png`（起点空心环 + 当前位置箭头）、`fix-32-pan.png`（拖动后瓦片完整）、`fix-34-collapsed.png`（收起后胶囊仍在计时）。

## 验证记录

在 Android 35（google_apis x86_64，Pixel 6）模拟器 + 本机 `code/server`（`ALLOW_DEV_AUTH=1`，HTTP 8080）上跑通过：

1. 冷启动 → 引导页 → 登录页（可改服务器地址）→ 本地体验登录 → 主页地图
2. 地图瓦片、定位点、精度、三段运动切换、累计领地卡、底部导航
3. 「开始」→ 确认弹层 → 记录页 → GPS 注入 41 个点（2.5s 间隔、边长约 125m 的方形）→ 实时距离 488m、围合 1.57 公顷、点数 41、提示「可以回到起点收口」
4. 「结束」→ 服务端结算 → 「领地已落印 · 1.57 公顷」、几何预览、净增/该层总领地/里程/用时
5. 返回地图：累计跑步领地 1.57 公顷、1 块、已收口 1 次
6. 依次打开：我的、运动记录（空态）、设置/通知/排行榜/护照/赛季/反馈等页面
7. 真机（HONOR MAA-AN00，Android 16）安装 `2.2.0-android.2`，地图/登录/意见反馈提交成功，服务端 `db.json` 落库
8. 华为账号登录：登录页主按钮与错误提示已验证（模拟器无 HMS Core；荣耀真机待 AGC 配置后走完整授权）
9. `2.2.1-android.1` release 签名包安装启动正常，`apksigner` 校验 v2 签名通过；release 包直连线上 HTTPS 服务端，尝试开发登录被服务端正确拒绝（证明 TLS 与 `cleartextTrafficPermitted=false` 配置正常，见 `dist/release-03-prod-login.png`）
10. 线上跨端互通（脚本 `E:\jdk\interop.mjs` / `interop2.mjs`，2026-12-07）：账号 A 走 `/sessions` + 53 点 + `/finish` 落印 22450.52 m²；账号 B 用 `/territories` 看到 A 的领地（几何 `MultiPolygon`、坐标 `[lng,lat]`）、读详情、在 `/changes` 看到落印；全国榜 A 第 2、城市榜（杭州）A 第 1；`/feedback` 带 1 张 PNG 提交成功，后台 `/admin/feedback/{id}/image/0` 取回 200/89B PNG。测试账号与反馈随后已 `DELETE /me` 清理，线上 `ALLOW_DEV_AUTH` 复位为 `0`（`/v1/auth/dev` → 404「开发登录未开启」）。
11. 反馈截图：安卓端最多 3 张、长边 1280、JPEG q80，与鸿蒙 `FeedbackPage.ets` 的处理一致；表单实测出现「截图（可选，最多 3 张）」与「截图会压到长边 1280 再上传」（小米 15，见 `dist/xiaomi-16-form.png`）。

关键截图在 `code/android/dist/`：`shot-01-onboarding.png`、`shot-02-login.png`、`shot-08-mine-fixed.png`、`shot-09-records.png`、`shot-13-home-hz2.png`、`shot-18-workout-dense.png`、`shot-19-settlement-ok.png`、`shot-21-map-territory.png`、`shot-33-final-map.png`（初始缩放 15，可见自绘领地）。

注意：服务端 `closure.js` 在相邻保留点距离 >80m 时会切段（真实跑步 2.5s 采样约 7m，不受影响）；用模拟器注入 GPS 时点间距需小于 80m，否则会得到「未闭合」的 `open` 结果。

