# 圈地运动 3.0 战报 H5Pro 重构与新视觉（v0.1 草案）

> 状态：草案，待评审；设计稿已在 `design/battle-report/` 输出。
> 关联：[会员 H5Pro 架构](./MEMBER-H5PRO.md) · [会员界面 PRD/UX](./MEMBER-UX.md) · [PRD 2.2](../../PRD.md) · [UX 2.2](../../UX.md)
> 范围：单次运动结算后的「领地战报」页、战报卡、分享卡。不改领地结算规则，不改服务端数据口径。

## 0. 一页结论

1. **战报页与分享卡从双端原生各写一套，改为 H5Pro 一套 H5**：HarmonyOS/Android 共用同一张卡、同一套文案、同一套导出尺寸。
2. **原生只保留数据/截图/分享能力**：取领地详情、可选圈内地图截图、H5 容器截图导出、系统分享、保存相册；H5 不碰登录、支付、地图交互。
3. **新视觉做两套风格**：
   - **SIGNAL（默认）**：近黑底、酸性信号绿、扫描线/网格、发光领地轮廓、巨号面积；像“夜间测绘终端”。
   - **BLUEPRINT（测绘图版）**：纸白网格、深绿界址线、图幅/基准/界址点条；像“一张刚打印出来的地籍图”。
4. **数据全部来自服务端**：面积、收口次数、周长、落印时间、领地码；H5 只做格式化与排版，不编造、不估算。
5. **隐私默认**：只画领地外环，不画轨迹点、不显示精确坐标；分享卡默认隐藏昵称（可开关）。
6. **验收**：360×480 卡双端截图 diff ≤2%；导出 1080×1440；最小字号 ≥10；点击区 ≥44；三屏设计稿已通过 `check_design`。

## 1. 现状与为什么重构

### 1.1 现状

| 端 | 文件 | 现状 |
| --- | --- | --- |
| HarmonyOS | `code/harmony/entry/src/main/ets/pages/BattleReportPage.ets` | 360×480 卡，两风格（战报/测绘图版），Canvas 绘制轮廓，支持圈内地图截图、显示昵称、保存相册、系统分享 |
| Android | `code/android/app/src/main/kotlin/com/landenclosure/app/ui/screens/BattleReportScreen.kt` | 近似卡面，文本分享为主，未完全对齐 HarmonyOS 的图片保存/两风格 |
| 服务端 | `GET /territories/{id}` | 返回 Territory：id/name/sport/owner/areaM2/acquiredAt/revision/geometry/emblem |

问题：

- 双端卡面各自实现，字体、间距、轮廓比例、分享文案会漂移；
- Android 目前偏文本分享，和 HarmonyOS 的“图片战报”体验不一致；
- 新视觉（SIGNAL/BLUEPRINT）如果继续双端手写，会变成两套维护成本。

### 1.2 为什么用 H5Pro

战报是“数据 → 排版 → 截图/分享”的展示型页面，交互少、视觉要求高、双端一致性要求高，适合 H5；地图/记录/结算仍原生。H5Pro 让同一张卡在双端像素级一致，导出尺寸也由同一套 DOM 控制。

## 2. 范围与边界

### 2.1 H5 交付

- 战报页 `/battle/:territoryId`
- 战报卡（360×480，3:4）
- 测绘图版卡（360×480，3:4）
- 分享故事卡（1080×1920，9:16；可切 3:4 / 1:1）
- 风格切换、显示昵称、圈内地图开关
- 保存图片、系统分享、分享文案

### 2.2 原生保留

- 读取领地详情与徽章（或 H5 通过 API 读，原生提供 token）
- 可选的圈内地图截图（`BattleMapCapture`：图片 + 归一化轮廓点）
- H5 容器截图导出（3×，1080×1440 / 1080×1920）
- 保存相册、系统分享面板
- 登录态/token、深链、返回

### 2.3 不做

- 不在 H5 里画地图交互、不重新结算、不修改领地；
- 不显示轨迹点、精确经纬度、门牌；
- 不做“战力/排名/胜负”等竞技文案；
- 不做动态下发可执行代码；H5 只做展示与导出。

## 3. 数据契约

### 3.1 战报 DTO

```ts
type BattleReport = {
  territoryId: string;
  name: string;              // 领地名称，空则「未命名领地」
  sport: 'run' | 'ride' | 'walk';
  owner: { nickname: string; shortCode: string };
  areaM2: number;            // 服务端结算面积
  acquiredAt: string;        // ISO 时间
  revision: number;          // 收口次数
  emblemId: string;          // 徽记 id
  ring: [number, number][];  // 外环 [lng, lat]，只外环
  map?: { imageUrl: string; points: [number, number][] }; // 可选圈内地图
};
```

派生字段（H5 计算，必须与原生一致）：

- `areaKm2 = (areaM2 / 1_000_000).toFixed(2)`
- `areaExact = thousands(round(areaM2))`
- `perimeterM = 球面近似外环周长`（与结算口径一致）
- `heldDays = max(0, days(now - acquiredAt))`
- `serial = (hash(id) % 997 + 1).padStart(3, '0')`
- `ownerText = showNickname ? nickname + ' · ' + shortCode : '匿名跑者'`
- `dateText = 中文日期(acquiredAt)`

### 3.2 数据规则

- 面积以服务端 `areaM2` 为准；H5 不重新算面积。
- 周长只在有 ≥3 个外环点时显示；否则 `—`。
- 领地码/战报号由 `territoryId` 派生，同一块地永远同号。
- 昵称关闭时，不请求/不展示昵称；分享文案也不带昵称。
- 地图截图只用于卡面裁切；图片不落到 H5 的 localStorage。

## 4. 架构

```
原生 App
  ├─ 战报路由 /battle/:id
  ├─ H5Pro 容器（ArkWeb / WebView）
  │    ├─ H5 战报页 + 卡面 + 分享卡
  │    └─ window.BattleBridge
  ├─ Territory API（或 H5 直连 /v1，原生给 token）
  ├─ BattleMapCapture（可选）
  └─ snapshot / share / save
```

### 4.1 Bridge 方法

| 方法 | 说明 |
| --- | --- |
| `ready()` | 返回容器版本、安全区、主题、平台 |
| `auth.getToken()` | 短期 token，内存 |
| `battle.get(territoryId)` | 返回 BattleReport DTO（含 ring、emblem） |
| `battle.map(territoryId)` | 返回可选圈内地图 imageUrl + 归一化 points |
| `capture.export({format, scale})` | 原生对 H5 容器截图，返回 PNG/JPEG data |
| `share.image({dataUrl, text})` | 调起系统分享 |
| `save.image({dataUrl})` | 保存相册 |
| `openNative({route})` | 返回地图/领地 |
| `track(event, props)` | 埋点 |

### 4.2 导出

- 卡面按 360×480 CSS px 设计，导出 `scale=3` → 1080×1440。
- 分享卡 360×640 设计，导出 1080×1920（9:16）；切 3:4/1:1 用同一 DOM 的 `data-format` 调整画布。
- 导出用原生容器截图，不用 `html2canvas` 重画，避免字体/滤镜差异。
- 导出前等待 `document.fonts.ready` 与图片加载；失败重试 2 次；不扣任何权益。

## 5. 新版视觉

### 5.1 SIGNAL（默认）

- 近黑 `#08120c` 底，酸性信号绿 `#c8ff4d`，琥珀 `#ffb25c`，冷青 `#6fe7d8`。
- 网格、扫描线、角落定位框、发光领地轮廓、超大 `0.42 km²`。
- 信息层级：领地名称 → 面积 → 轮廓 → 收口/持有/周长 → 战报号/日期。
- 气质：夜间测绘终端、信号锁定；不是游戏战绩、不是霓虹赛博。

### 5.2 BLUEPRINT（测绘图版）

- 纸白 `#f2f6f3` 底，深绿 `#0a4a3a` 界址线，网格纸纹理。
- 图幅 `1:2000`、基准 `WGS84`、界址点 `128`、图号/收口/周长。
- 气质：地籍图/测绘图，克制、可打印；与 SIGNAL 共用同一数据。

### 5.3 分享卡

- 9:16 竖版：顶部品牌、领地名称、面积、轮廓、统计、底部“每一块地，都有出处。”。
- 3:4 与 1:1 只改画布，不删关键信息；不把长文案塞进 1:1。
- 默认隐藏昵称；分享文案不得含精确坐标/轨迹。

### 5.4 设计稿

- `design/battle-report/battle-report.html`：SIGNAL 战报页
- `design/battle-report/battle-blueprint.html`：BLUEPRINT 战报页
- `design/battle-report/battle-share.html`：9:16 分享卡
- `design/battle-report/tokens.css` / `battle.css` / `icons.svg`

## 6. 状态与降级

| 状态 | 表现 |
| --- | --- |
| 载 | 卡面骨架；不显示 0.00 假数据 |
| 空 | “这块地可能已经被整块划走了” + 返回地图 |
| 错 | 原文 + 重试；保留返回 |
| 离线 | 有缓存则只读展示；无缓存则重试；不显示“分享成功” |
| 无轮廓 | 显示领地名称 + 面积 + “轮廓暂不可用”，不画假形状 |
| 地图不可用 | 回退 SIGNAL 轮廓，不阻断分享 |
| 昵称关闭 | 所有位置显示“匿名跑者”，分享文案同步 |
| 导出失败 | “图片没生成，重试”；不扣权益、不静默失败 |

## 7. 性能、安全与埋点

- 卡面首屏 ≤300ms（数据到后）；导出 ≤2s；图片 ≤1.5MB。
- 不加载外部字体/第三方脚本；只加载本地 token/图标/地图截图。
- token 走 Bridge，内存保存；不允许 H5 直接读相册/通讯录。
- 不显示精确坐标；地图截图不含轨迹点；分享文案不含坐标。
- 埋点：`battle_view`、`battle_style_switch`、`battle_export`、`battle_share`、`battle_save`、`battle_fail`（code/style/platform）。

## 8. 验收

- 双端 360×480 卡截图 diff ≤2%；关键文字不裁切、不重叠。
- 1080×1440 / 1080×1920 导出清晰，字号/边距按 3× 等比。
- 三种格式（3:4/9:16/1:1）都不丢面积、领地名称、战报号。
- 昵称关闭、地图不可用、无轮廓、离线四种状态都通过。
- 最小字号 ≥10；点击区 ≥44；对比度正文 ≥4.5:1。
- 设计稿 `check_design` 三屏通过（当前已通过；后续改动需复跑）。

## 9. 迁移步骤

1. **3.0.0**：H5 战报只读预览 + 导出/分享；原生路由包一层 H5Pro；保留原生卡兜底。
2. **3.0.1**：双风格切换、圈内地图、保存相册、分享格式；双端对齐后删除原生卡。
3. **3.1**：战报历史/合集/分享统计；仍不碰领地规则。

## 10. 开放问题

1. 战报是否允许用户编辑文案/贴纸？本期不做，避免审核与版权问题。
2. 圈内地图是否需要商用授权？与会员灯光图共用同一地图授权。
3. 分享卡是否带用户头像/昵称？默认匿名；用户主动开启才显示。
4. 9:16 之外是否要 16:9 横版？先做 3:4/9:16/1:1，横版 3.1 评估。
5. H5Pro 容器截图在低端 Android 的导出耗时？需真机测，超过 3s 给进度态。

## 11. 实现落点（v0.1）

- 运行包：`code/h5/battle-report/`；入口 `index.html`（战报）、`share.html`（分享尺寸），说明见 `README.md`。
- 页面与设计稿同源：`styles/tokens.css`、`styles/battle.css` 从 `design/battle-report/` 复制；`styles/app.css` 只补运行态（圈内地图、加载/错误、3:4/1:1）。
- 纯函数：`src/battle-model.js` 负责 DTO 归一化、只取外环、稳定编号、投影/界址点、面积/周长/日期格式化；`test/model.test.mjs` 用 Node 单测。
- Bridge：`src/bridge.js` 自动选 `window.BattleBridge` / `window.H5Pro` / `BrowserBridge`；`src/export-flow.js` 管等字体/图片、冻结动效、`capture.export`、重试 2 次。
- 导出比例：3:4 = 1080×1440、9:16 = 1080×1920、1:1 = 1080×1080；浏览器兜底用 `foreignObject`，生产必须走原生容器截图。
- 数据契约、Bridge 方法、接入步骤、已知边界见 `README.md`；预览用 `?mock=1`，mock 不是生产兜底。
