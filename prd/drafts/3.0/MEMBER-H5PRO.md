# 圈地运动 3.0 会员界面 H5Pro 跨平台交付架构（v0.1 草案）

> 状态：草案，待评审；未进入 3.0 PRD/UX。
> 关联：[会员/积分 v0.5](./MEMBER-POINTS.md) · [会员界面 PRD/UX v0.1](./MEMBER-UX.md) · [商业模型 v0.4](./BUSINESS.md) · [PRD 2.2](../../PRD.md) · [UX 2.2](../../UX.md)
> 口径：本文的 **H5Pro** 指“H5 页面 + 原生容器 + 统一 Bridge”的会员 UI 跨端方案。若评审指定某厂商 H5Pro 运行时，只替换容器适配层，页面、Bridge 契约与验收不变。

## 0. 一页结论

1. **3.0 起，会员相关界面全部走 H5Pro 一套 H5**：会员中心、付费墙、权益详情、墨水钱包、兑换、订阅管理、到期召回、订单/帮助。
2. **原生只保留“不能 H5 化”的能力**：登录、支付（IAP）、地图、记录/结算、权限、推送、深链、账号注销。
3. **支付不在 H5 里发生**：H5 只发起 `purchase.start`，由原生 IAP 完成，服务端验单后回调；H5 不碰卡号、不碰支付 SDK。
4. **一致性靠三件事**：同一套 design token、同一套页面/状态/文案、同一套埋点；容器只提供安全区、主题、网络、生命周期。
5. **验收硬指标**：双端关键页截图 diff ≤2%；首屏 ≤1.5s（4G）；崩溃率 <0.5%；支付回调对账 100%；容器过旧可回退原生页。
6. **成本**：不新增付费 License（自建容器；若采购厂商运行时另计）；一次性适配/云测约 ¥1–2 万，在 30 万建设预算内消化；月 CDN/监控 ≤¥500。**不新增第 4 人**。
7. **最大风险不是 H5 性能，是支付渠道**：HarmonyOS 华为 IAP 15%，Android Google Play 可能 15%/30%；H5Pro 统一 UI，不统一分成，净收入率要按端重算。

## 1. 决策与边界

### 1.1 为什么是 H5Pro

| 问题 | 原生双端 | H5Pro |
| --- | --- | --- |
| 会员页/付费墙/钱包/兑换 | HarmonyOS ArkTS + Android Compose 各写一套 | 一套 H5，双端复用 |
| 文案/价格/活动调整 | 发版，等审核 | 服务端下发 + H5 发布，小时级 |
| 体验一致性 | 两套实现容易漂移 | 同一份 DOM/CSS/状态机 |
| 3 人团队 | 双端 + 后端已满 | 客户端只维护容器/Bridge，业务在 H5 |
| 风险 | 双端 bug 双份 | 容器/Bridge 是单点，需要契约测试 |

**结论**：会员是“交易 + 内容展示”型界面，变化快、一致性要求高，适合 H5Pro；地图/记录/结算是高频、重交互、离线场景，继续原生。

### 1.2 范围

**H5 交付（3.0 P0）**

- 会员中心 `/member`
- 付费墙 `/member/paywall`（月付/年付/首月 ¥1）
- 权益详情 `/member/entitlements`（9 项）
- 墨水钱包 `/member/ink`
- 兑换体验 `/member/ink/redeem`
- 订阅管理 `/member/subscription`
- 到期/召回 `/member/expired`
- 订单/帮助 `/member/orders`、`/member/help`

**原生保留**

- 登录/登出、华为账号/微信登录
- 支付：华为 IAP；Android 按商店（Google Play Billing 后置评估）
- 地图、轨迹记录、结算、领地、榜单
- 权限、后台定位、推送、深链、账号注销、隐私设置
- 作品生成任务的服务端调度（H5 只展示状态）

**不做**

- 不把地图/记录/结算搬进 H5。
- 不做 H5 内支付、H5 内登录表单、H5 内任意 URL 跳转。
- 不做“网页版会员中心”对外投放；H5 只在 App 容器内运行。
- 不引入 Flutter；H5Pro 是会员 UI 的容器方案，不改变核心端技术栈。

### 1.3 成功标准

| 维度 | 目标 |
| --- | --- |
| 一致性 | HarmonyOS/Android 关键页截图 diff ≤2%；同一状态同一文案 |
| 性能 | 首屏 ≤1.5s（4G）；TTI ≤2.5s；页面切换 ≤300ms |
| 稳定 | 容器崩溃率 <0.5%；H5 JS 错误率 <0.1%；支付回调对账 100% |
| 可运营 | 价格/文案/活动可配置；灰度 5%→20%→100%；5 分钟回滚 |
| 安全 | 无 token 出现在 URL；无 H5 支付；Bridge 方法白名单；CSP 生效 |
| 成本 | 不新增人力；一次性 ≤¥2 万；月 ≤¥500 |

## 2. 架构

### 2.1 分层

```
┌─────────────────────────────────────────────┐
│  原生 App（HarmonyOS ArkTS / Android Kotlin）│
│  ┌──────────────┐  ┌──────────────────────┐  │
│  │ 原生页面      │  │ H5Pro 容器            │  │
│  │ 地图/记录/结算│  │ ArkWeb / WebView      │  │
│  │ 登录/支付     │  │ + Bridge + 安全区     │  │
│  └──────────────┘  └──────────┬───────────┘  │
│         │                    │               │
│         └──── Native Bridge ─┘               │
└─────────────────────────────┬───────────────┘
                              │ HTTPS
┌─────────────────────────────▼───────────────┐
│  H5 应用（一套代码，CDN 发布）                │
│  Router / Pages / Design Tokens / API Client │
│  State / Telemetry / Error Boundary          │
└─────────────────────────────┬───────────────┘
                              │ /v1
┌─────────────────────────────▼───────────────┐
│  服务端：entitlement / ink / order / 内容     │
└─────────────────────────────────────────────┘
```

### 2.2 技术栈

- H5：Vue 3 + Vite + TypeScript（若团队更熟 React 可换，架构不变）；Pinia/轻量状态；Vue Router。
- 样式：CSS Variables + design token；不引重型 UI 库；组件自建，保证品牌一致。
- 构建：Vite 多入口/路由级拆包；产物带 hash；`manifest.json` 版本清单。
- 容器：HarmonyOS `Web`/ArkWeb 组件；Android `WebView`；同一套 H5 包。若厂商 H5Pro 运行时只覆盖 HarmonyOS，Android 用同套 H5 + 自建 WebView 容器，Bridge 契约、token、验收标准不变。
- Bridge：原生注入 `window.H5Pro`；H5 只调用白名单方法；Promise + 超时 + 错误码。
- 监控：前端错误、性能、Bridge 失败、支付回调；埋点统一 schema。

### 2.3 目录建议

```
h5/
├── src/
│   ├── pages/member/...
│   ├── components/...
│   ├── bridge/            # H5Pro 封装、mock
│   ├── api/               # /v1 客户端
│   ├── design/            # token -> CSS vars
│   ├── telemetry/
│   └── main.ts
├── manifest.json          # 版本、最小容器版本、灰度
└── vite.config.ts
```

### 2.4 体验站部署（2026-12-09）

H5 以静态资源部署在现网 nginx `/h5/`，与 App 内 rawfile 共用同一套代码：

- 战报 H5：`https://120-25-102-120.sslip.io/h5/battle-report/`
- 战报分享：`https://120-25-102-120.sslip.io/h5/battle-report/share.html`
- 会员 H5：`https://120-25-102-120.sslip.io/h5/member/`

部署目录 `/opt/land-enclosure/h5`，`Cache-Control: no-store`；发布后可直接在浏览器体验，
不影响 App 内 `$rawfile` 版本。当前线上 `index.html`、`styles/battle.css`、`src/report.js`、
`share.html` 已与分支逐文件 SHA-256 比对一致。

## 3. Bridge 契约

### 3.1 原则

- **白名单**：只暴露下表方法；不接受任意 URL、任意方法名。
- **Origin 校验**：容器只加载固定 HTTPS 域名；Bridge 调用校验来源。
- **Token 不进 URL**：容器在 `ready` 后通过 Bridge 注入短期 token；H5 只放内存。
- **支付不在 H5**：H5 只发起购买意图；支付、验单、回调都在原生/服务端。
- **幂等**：购买、兑换、领取都带 `idempotencyKey`；重复调用返回同一结果。
- **超时**：普通 Bridge 5s；支付 120s；超时返回可重试错误。

### 3.2 方法表

| 方法 | 方向 | 入参 | 返回/说明 |
| --- | --- | --- | --- |
| `H5Pro.ready()` | H5→Native | — | `{platform, containerVersion, safeArea, theme, locale}` |
| `auth.getToken()` | H5→Native | — | `{token, expiresAt}`；短期，内存 |
| `user.get()` | H5→Native | — | `{id, nickname, avatar}` |
| `entitlement.get()` | H5→Native | — | `{state, source, expiresAt, features, signed}` |
| `ink.get()` | H5→Native | — | `{balance, lots, tasks, catalog}` |
| `ink.claim(taskKey, period)` | H5→Native | 任务键/周期 | 服务端幂等；返回新余额 |
| `ink.redeem(sku, idempotencyKey)` | H5→Native | 商品/幂等键 | 返回 entitlement |
| `purchase.start({sku, source})` | H5→Native | 商品/来源 | `{status, orderId}`；原生 IAP |
| `purchase.restore()` | H5→Native | — | 恢复购买 |
| `share({type, payload})` | H5→Native | 分享类型/内容 | 调起系统分享 |
| `openNative({route, params})` | H5→Native | 白名单路由 | 打开原生页（如登录/注销） |
| `track(event, props)` | H5→Native | 事件/属性 | 统一埋点 |
| `ui.setTitle/toast/close` | H5→Native | 文案 | 容器 UI |
| `lifecycle.on(event, cb)` | Native→H5 | `foreground/background/logout/theme/network` | 生命周期 |

### 3.3 错误码

`OK`、`AUTH_REQUIRED`、`NETWORK`、`PAYMENT_CANCELLED`、`PAYMENT_FAILED`、`IAP_UNAVAILABLE`、`ENTITLEMENT_STALE`、`INK_INSUFFICIENT`、`INK_LIMIT`、`RATE_LIMITED`、`CONTAINER_TOO_OLD`、`UNKNOWN`。

H5 对每个错误码有固定文案与动作；不允许直接弹原始错误。

## 4. 关键时序

### 4.1 打开会员页

```
用户点“制图局会员”
→ 原生创建/复用 H5Pro 容器，预置安全区/主题
→ H5 ready()
→ auth.getToken() + entitlement.get() + ink.get()
→ 渲染会员中心（骨架屏 ≤300ms）
→ 失败：5s 超时，展示重试；连续 2 次失败 → 原生兜底页
```

### 4.2 购买

```
H5 付费墙点“¥3 立即支持”
→ purchase.start({sku, source})
→ 原生 IAP（华为/Google）
→ 支付成功，原生把 orderId/token 交服务端验单
→ 服务端写 entitlement，返回 signed
→ 原生回调 H5（purchase.result）
→ H5 重新 entitlement.get()，刷新权益
```

**约束**：H5 不接触支付凭证；不以客户端回调作为发货依据；服务端验单为准；失败/取消有明确文案。

### 4.3 墨水兑换

```
H5 点“200 墨水换 7 天”
→ ink.redeem({sku, idempotencyKey})
→ 服务端事务：扣 lot、写 ledger、写 entitlement
→ 返回 entitlement
→ H5 刷新钱包/会员状态
```

失败：余额不足/超限/风控/网络；不扣墨水或原路回滚。

### 4.4 到期/召回

```
原生推送/站内信 → 深链 /member/expired
→ H5 读 entitlement（expired）
→ 展示“作品还在，续费继续生成”
→ 续费走 4.2
```

### 4.5 登录/退出

- 登录：原生完成，H5 不渲染账号密码表单。
- 退出：原生清 token → `lifecycle.logout` → H5 清内存缓存/跳登录兜底。
- 切换账号：容器销毁重建，避免残留。

## 5. 一致性与设计规范

### 5.1 Token 单一来源

- 3.0 新增 `design/tokens/3.0.json` 为唯一来源；构建生成：
  - H5：`tokens.css`（CSS Variables）
  - HarmonyOS：ArkTS token 常量
  - Android：Compose token
- 禁止 H5 手写颜色/字号/圆角/阴影/时长；CI 检查硬编码。

### 5.2 布局/安全区

- 基准 360×780 vp；H5 用 `env(safe-area-inset-*)` + 容器传入的 `safeArea`。
- 顶部导航由容器提供（标题/返回），H5 不重复画状态栏。
- 底部按钮避开手势区；键盘弹起时按钮上移。

### 5.3 深色/字体/无障碍

- 深色模式跟随系统 + 容器 `theme`；两套 token 都测。
- 字体：`HarmonyOS Sans SC`/`Noto Sans SC`/system-ui；不打包 10MB 中文字体。
- 正文 ≥14px；触控 ≥44×44；对比度 ≥4.5:1；支持系统字体放大 1.3×。
- `prefers-reduced-motion` 时关闭非必要动效；动效 200–300ms。

### 5.4 状态一致

每个页面必须有：加载（骨架）、空、错误、离线、无权限、已过期、支付中、支付失败。双端文案同一份 JSON，不各写一套。

### 5.5 验收

- 双端 360×780 截图对比：关键页 diff ≤2%，非关键页 ≤5%。
- 同一账号在双端看到的会员状态/到期日/墨水余额一致（±1 次刷新）。
- 同一操作双端埋点事件名/参数一致。

## 6. 性能

| 指标 | 目标 | 手段 |
| --- | --- | --- |
| 首屏 | ≤1.5s（4G） | 路由拆包、预加载、骨架、CDN、HTTP 缓存 |
| TTI | ≤2.5s | 首屏只请求必要接口；并行 `entitlement/ink` |
| 包体 | 首屏 ≤300KB gzip；总 ≤2MB | 按路由拆；图片 WebP；不引大 UI 库 |
| 切换 | ≤300ms | 容器复用；页面缓存 |
| 内存 | ≤150MB | 图片懒加载；长列表虚拟化 |
| 低端机 | 可用 | 降动效/降图；Android 10 起测 |

- 登录后预加载会员 H5 包；首次打开不白屏。
- 接口 P95 ≤500ms；超时 5s；重试 2 次（指数退避）。
- H5 错误不拖垮原生；容器崩溃可重启并回退原生页。

## 7. 安全与合规

- **传输**：HTTPS；CSP `default-src 'self'`；禁止 `eval`/内联脚本；资源 SRI。
- **容器**：只加载固定域名；禁止 `file://`、`javascript:`、任意 `window.open`；外链走原生确认页。
- **Token**：Bridge 注入，内存保存；不写 URL/localStorage；15 分钟短期；退出即清。
- **权益**：服务端返回 signed entitlement；H5 只展示；生成/兑换接口二次校验；不信任客户端。
- **支付**：H5 不接支付 SDK；服务端验单；订单幂等；退款/拒付回调更新 entitlement。
- **隐私**：不采集通讯录/位置（会员页不需要）；埋点不含手机号/openid 明文；提供隐私政策/注销入口。
- **审核**：H5 内容可配置但不能绕过审核；敏感文案/价格走配置审批；不做动态下发可执行代码。

## 8. 发布、灰度与回滚

- H5 独立版本 `3.0.x`；`manifest.json` 记录版本、最小容器版本、灰度比例、开关。
- 发布：5% → 20% → 100%；按容器版本/平台/用户分桶。
- 回滚：服务端切回上一版 manifest，5 分钟内生效；容器内置上一版兜底包（可选）。
- 兼容：容器最低版本 `3.0.0`；低于最低版本提示升级，或走原生兜底页。
- H5 发版不影响原生发版；但价格/权益变更仍需产品/法务确认。

## 9. 测试

| 层 | 内容 |
| --- | --- |
| 单元/E2E | 会员状态、兑换、支付回调、错误码、幂等 |
| Bridge 契约 | 双端 mock/真机：方法存在、参数、超时、错误码 |
| 视觉 | 双端截图 diff；深色/字体放大/安全区 |
| 性能 | 4G 首屏、低端 Android、内存、长列表 |
| 支付 | 沙箱：成功/取消/失败/重复回调/掉单/退款 |
| 安全 | CSP、Origin、Token 泄漏、Bridge 越权、XSS |
| 离线 | 断网打开、支付禁用、恢复后重试 |
| 灰度/回滚 | 5% 灰度、manifest 回滚、旧容器兜底 |

**上线门槛**：P0 bug 0；支付对账 100%；双端关键页 diff ≤2%；崩溃率 <0.5%；回滚演练通过。

## 10. 3.0 排期、人力与成本

### 10.1 排期

| 阶段 | 交付 |
| --- | --- |
| M1 | H5Pro 容器 + Bridge + 会员中心/付费墙/权益详情 |
| M2 | 墨水钱包/兑换/订阅管理/到期召回 |
| M3 | 双端一致性/性能/灰度/回滚；订单/帮助 |

### 10.2 人力（3 人）

- 产品/全栈：H5 页面 + 文案/埋点 + 验收。
- 客户端：HarmonyOS/Android 容器、Bridge、IAP、深链。
- 后端：entitlement/ink/order/验单/风控。
- **不新增第 4 人**；若 3.0.0 同时做双端容器 + 9 项权益，排期加 2 周，或 Android 非华为支付放 3.0.1。

### 10.3 成本

| 项 | 金额 | 说明 |
| --- | ---: | --- |
| License | ¥0 | 自建容器/开源运行时；若采购厂商 H5Pro，按报价另计 |
| 适配/云测 | ¥10,000–20,000 | 双端真机/云测/视觉基线；从 BUSINESS §4.4 测试设备/预备金列支 |
| CDN/监控 | ≤¥500/月 | 静态资源/前端错误 |
| 外采前端（可选） | ¥30,000–50,000 | 若 3 人排期不够；需重算 ROI |

> 以上在 30 万建设预算内消化；不改变 3 人/¥36k 人力模型。若外采，3.0 项目亏损增加 3–5 万，需重跑 ROI。

## 11. 风险

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 低端 Android WebView 性能 | 首屏慢/卡顿 | 包体预算、预加载、降级、原生兜底 |
| 支付渠道分成 | 净收入率下降 | 按端重算；HarmonyOS 先跑通；Android Google 15/30% 单独评估 |
| Bridge/容器版本碎片 | 白屏/调用失败 | 最低容器版本、契约测试、灰度、兜底页 |
| 双端一致性漂移 | 体验不一致 | token 单一来源、截图 diff、文案 JSON |
| H5 发版合规 | 审核/隐私风险 | 配置审批、无动态代码、隐私政策 |
| 3 人排期 | 延期 | 砍 Android 非华为支付到 3.0.1；不加人 |
| 离线/弱网 | 支付/兑换失败 | 只读缓存、禁用支付、重试与对账 |
| 安全 | token/XSS/Bridge 越权 | CSP、白名单、短期 token、服务端校验 |

## 12. 回写清单

- [x] BUSINESS §8.1/§9.1/§9.2、README、CHANGELOG 已登记；§4.4 预算注明 H5Pro 云测从测试设备/预备金列支。
- [x] 会员页 PRD/UX 规格见 [MEMBER-UX.md](./MEMBER-UX.md)（8 页 FR/状态/文案/验收）。
- [ ] 3.0 PRD：FR（会员页/付费墙/钱包/兑换/订阅/到期）、NFR（性能/安全/兼容）、容器与 Bridge 契约。
- [ ] 3.0 UX：会员页/付费墙/钱包/兑换/到期/错误态，双端同一套稿。
- [ ] 技术方案：H5 仓库、容器、Bridge、CDN、manifest、灰度/回滚。
- [ ] 数据/API：entitlement、ink、order、验单、退款/拒付回调。
- [ ] 支付：HarmonyOS 华为 IAP 先跑通；Android Google Play 分成单独测算。
- [ ] 测试：双端契约/视觉/支付/性能/安全/回滚用例。
- [ ] 法务/隐私：H5 隐私政策、SDK 清单、账号注销、数据导出。

---

**结论**：H5Pro 不是“把会员页套个网页”，而是“一套 H5 + 原生容器 + 硬契约”。它能把会员 UI 的双端一致性、迭代速度、3 人团队效率同时解决；代价是容器/Bridge 成为单点，必须用契约测试、灰度、兜底页和支付对账守住。3.0 先做 HarmonyOS + Android 的会员 UI 一致；支付按商店走，不假设统一分成。