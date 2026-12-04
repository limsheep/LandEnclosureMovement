# 圈地运动 · v1

跑步、骑行、步行各有一张领地地图：运动轨迹闭合后，圈出的范围记到你的名下；
别人在同一层画出覆盖它的圈，重叠部分改归对方。三层完全隔离。

本目录是评审通过的 `/prd/PRD.md` 与 `/prd/UX.md` 的实现：

```
code/
├── API.md                  客户端 / 服务端接口契约（v1）
├── harmony/                HarmonyOS 7.0+ 客户端（ArkTS / Stage 模型）
│   ├── COMPAT.md           首次构建清单、SDK 接口风险、已知取舍
│   ├── CONTRACTS.md        客户端内部分层与页面/服务契约
│   └── entry/…             页面、服务、公共几何与文案
├── server/                 结算服务端（Node 22 + Express + polygon-clipping）
│   ├── README.md           启动、联调、与 PostGIS 的差异
│   └── test/               规则验收测试（PRD 13 节）
└── tools/                  图标生成、本机 API 24 构建自检（verify-build.ps1）、
                            服务端部署验收（verify-service.mjs）
```

仓库根目录的 `deploy/` 是服务端部署目录：Windows 启停脚本、日志与部署说明。

## 快速开始

### 1. 服务端

```powershell
cd code\server
npm install
npm test          # 规则验收测试
npm start         # http://localhost:8787/v1
```

### 2. 鸿蒙客户端

需要 **DevEco Studio 26.0.0 或更高**（HarmonyOS 7.0 / API 26）：

1. 用 DevEco 打开 `code/harmony`，等待 Sync。
2. 在 AGC 建应用（包名 `com.landenclosure.app`），启用 Account Kit 与 Map Kit，
   把 `client_id` 填到 `entry/src/main/module.json5` 的 `metadata`。
3. 配置签名。
4. 把 `entry/src/main/ets/services/Config.ets` 的 `API_BASE` 改成服务端地址；
   真机联调时用电脑的局域网 IP，并在服务端设 `ALLOW_DEV_AUTH=1`、客户端设 `ALLOW_DEV_LOGIN = true`。
5. 运行到 HarmonyOS 7.0 真机（华为账号登录、地图、后台定位都需要真机）。

`COMPAT.md` 记录了构建验证结果、API 26 首次构建要核对的 SDK 接口，以及已知取舍。

## 实现范围（对照 PRD）

| 能力 | 位置 |
| --- | --- |
| 华为账号登录、昵称、注销 | `AuthService`、`LoginPage`、`MinePage`、`DeleteAccountPage` |
| 三层地图与视野查询、领地详情、放弃 | `MapPage`、`MapCanvas`、`TerritorySheet`、`TerritoryService` |
| 2.0 开场手册 3 屏（登录前，可跳过） | `OnboardingPage`、`Index` |
| 2.0 地图图例、比例尺、领地命名/编年史 | `MapPage.mapOverlay`、`MapCanvas.metersPerPixel`、`TerritorySheet` |
| 2.0 P0：D8 碎片 1 m²、D9 稳定 territoryId/lineageId、结算限流、8s 超时、速度交叉校验、云端记录分页 | `server/src/{settlement,config,speed,store,api}.js` |
| 地图默认定位当前位置、定位按钮 | `MapPage`、`MapCanvas`、`LocationService` |
| 开始确认、权限说明、后台记录说明 | `MapPage`、`LocationService`、`NotificationService` |
| 轨迹记录、暂停/继续、自动暂停、进程恢复 | `Tracker`、`LocalDb`、`WorkoutPage` |
| 轨迹起终点标记（绿色起点、红色终点，终点跟随移动） | `MapCanvas.ets`、`WorkoutPage.ets` |
| 闭合检测与预计面积（客户端预期） | `common/Closure.ets` |
| 结算、覆盖、整块划转、合并（服务端裁决） | `server/src/settlement.js` |
| 结算结果页（确认中/已发放/未发放/等待同步） | `SettlementPage`、`SettlementService` |
| 记录列表、详情、删除 | `RecordsPage`、`RecordDetailPage`、`RecordsService` |
| 我的、三层统计、编辑昵称、上传头像 | `MinePage` |
| 问题与建议、应用日志附件、版本/设备信息 | `FeedbackPage`、`FeedbackService`、`Logger` |
| 我的反馈、处理进展、官方答复 | `FeedbackHistoryPage`、`FeedbackDetailPage` |
| 版本管理、changelog、`GET /v1/version` | `version.json`、`scripts/version.mjs`、`Version.ets` |
| 反馈管理后台、状态/备注/日志/删除 | `/v1/admin/ui`、`admin-ui.js` |
| 城市榜 / 全国榜 | `LeaderboardPage`、`server/src/leaderboard.js` |
| 被覆盖通知（应用内 + 系统） | `NotificationsPage`、`NotificationService` |
| 隐私说明、权限顺序 | `PrivacyPage`、`MapPage` |

## 规则落点

- 三层常量、速度带、面积上下限：`harmony/entry/src/main/ets/common/SportConfig.ets` 与 `server/src/config.js` 两处，数值必须一致。
- 闭合判定：客户端 `Closure.ets`（预览）+ 服务端 `closure.js`（裁决）。
- 覆盖结算：服务端 `settlement.js`，严格按 PRD 2.0 §8.4：95% 整块划转（保留 territoryId/lineageId）、
  D8 差集碎片 1 m²、3 m 合并、净增面积、8 秒结算超时。
- 领地身份：`territoryId` 稳定，`lineageId` 记录血脉，`revision` 供客户端乐观更新；
  整块划转只换主人，合并保留与 G 相交最大的存续领地。
- 几何：WGS84 存储，华为地图绘制前转 GCJ-02（`common/Coord.ets`）。

## 部署

```powershell
powershell -ExecutionPolicy Bypass -File deploy\start.ps1     # 后台启动，默认 8787
powershell -ExecutionPolicy Bypass -File deploy\status.ps1    # 进程 / 健康 / 日志
powershell -ExecutionPolicy Bypass -File deploy\stop.ps1      # 停止，保留数据
node code\tools\verify-service.mjs --base http://127.0.0.1:8787/v1   # 部署后验收
```

详见 `deploy/README.md`（参数、防火墙、客户端联调、生产注意事项）。

## 验证状态

| 验证 | 结果 |
| --- | --- |
| 服务端规则测试（PRD 13 节 1–12 + P0） | `npm test` **57/57 通过**（含华为验签、头像、反馈/后台、版本、分页/限流、D9 稳定 id、速度交叉校验、领地命名、通知全部已读、护照、徽记、赛季、悬赏、对手、变化、夺回、赛季奖励） |
| 客户端体验逻辑（Format / Copy / Closure / Geo / Coord / Theme / FeedbackLabels / Version） | **63/63 通过** |
| 体验链路（登录→开场→地图→开始→运动→结算→2.0 P0→记录→榜单→通知→反馈/版本/头像/命名→账号→网络→启动） | **102/102 通过** |
| 源码契约（权限 / 导航 / 文案集中 / 无障碍 / 关键接线 / 2.0 新页面） | **31/31 通过** |
| 用例映射（CASES.md ↔ 测试 ↔ 发布清单） | **201 条自动化用例（含 5 条真机 UI 冒烟），完整** |
| 华为登录验签（RS256 / PS256 + JWKS、iss/aud/exp） | 单元测试通过，线上已发布 |
| 服务端接口端到端冒烟（登录→开始→上传点→结算→视野→榜单→三层隔离→幂等） | **通过** |
| 服务端真实进程验收（`verify-service.mjs`：结算 / 覆盖 / 通知 / 账本 / 幂等 / 重启持久化） | **通过**，部署实例 `--base` 复验通过 |
| 客户端 ArkTS 编译 / HAP 打包（本机 API 24 SDK） | **通过**，产出未签名 HAP |
| 客户端 API 26 编译与真机 | 本机无 API 26 SDK，**未执行**；首次构建按 `harmony/COMPAT.md` 核对 |
| 真机 UI 冒烟（hdc 启动 + 布局 dump） | **通过**（DEV-02 已登录冷启动） |

## 体验测试与发布门禁

`/test` 是 APP 体验功能的自动化测试与发布门禁，不依赖第三方包：

```powershell
node test\run-all.mjs              # 全部自动化用例（不含真机）
node test\run-all.mjs --gate       # 发布门禁
node test\run-all.mjs --device     # 额外跑真机 UI 冒烟
node test\run-all.mjs --list       # 列出套件
```

- 用例目录：`test/cases/CASES.md`（201 条自动化 + 21 条真机人工）
- 发布清单：`test/cases/RELEASE-CHECKLIST.md`
- 维护规则：体验改动必须同步更新用例；纯问题修复必须补回归用例；
  每次发布 / 部署前全量通过（`deploy/start.ps1` 与 `deploy/prod/deploy.ps1` 已默认接入）。
- 详细说明：`test/README.md`。

客户端自检可以复跑：

```powershell
powershell -ExecutionPolicy Bypass -File code\tools\verify-build.ps1
```

它把工程复制到临时目录、临时降为 API 24 后跑真实 hvigor，不改交付文件。
页面层（ArkUI struct）已经过真实 ArkTS 编译器检查，不再只是静态审阅。

