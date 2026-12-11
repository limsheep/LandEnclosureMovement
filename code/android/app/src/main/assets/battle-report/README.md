# 战报 H5Pro 包

单次运动战报的 H5 实现。与 `design/battle-report/` 共用同一套视觉变量和 DOM 结构；设计稿是静态基线，这里是可接 Bridge 的运行包。

## 跑起来

```bash
# 目录下任意静态服务器；不要用 file:// 测导出（fetch CSS 会被浏览器拦）
python -m http.server 4173
# 打开 http://127.0.0.1:4173/index.html?mock=1
```

没有原生 Bridge 时自动走 `BrowserBridge` + `mock-battle.js`；`?mock=1` 可强制预览数据。生产环境必须由容器注入 `window.BattleBridge` 或 `window.H5Pro`，**mock 不是生产兜底**。

## 页面

| 文件 | 用途 | 关键点 |
| --- | --- | --- |
| `index.html` | 战报页 | 360×480 卡、SIGNAL/BLUEPRINT、圈内地图/昵称开关、保存/分享 |
| `share.html` | 分享尺寸页 | 3:4 / 9:16 / 1:1，保存图片、系统分享 |

## 目录

```text
battle-report/
  index.html
  share.html
  README.md
  src/
    battle-model.js   DTO 归一化、外环提取、编号、面积/周长/日期格式化（纯函数，可 Node 单测）
    mock-battle.js    仅预览数据
    bridge.js         原生/H5Pro/浏览器三种 Bridge
    capture.js        浏览器兜底 foreignObject 导出；生产走原生
    export-flow.js    等字体/图片 → 冻结动效 → 截图 → 重试
    report.js         战报页交互与渲染
    share.js          分享页交互与渲染
    ui.js             无框架 UI 工具
  styles/
    tokens.css        与设计稿同源变量
    battle.css        卡面/页面视觉
    app.css           运行态补充：地图图、加载/错误、3:4/1:1
    icons.svg
  test/model.test.mjs
```

## DTO

`battle.get` 返回：

```json
{
  "id": "T-0042-7A",
  "name": "徐汇滨江",
  "emblem": "图",
  "sport": "run",
  "owner": { "nickname": "林", "shortCode": "7A2F" },
  "areaM2": 420000,
  "revision": 12,
  "acquiredAt": "2026-11-01T01:00:00Z",
  "geometry": { "type": "Polygon", "coordinates": [[[121.45, 31.18]]] },
  "map": { "imageUrl": "https://..." }
}
```

- `areaM2` 是服务端结算面积，H5 **不重算**；`geometry` 只取面积最大外环，不画洞、不画轨迹点。
- `revision` 是收口次数；`heldDays` 由 H5 按 `acquiredAt` 与当前时间算，仅展示。
- `map` 是原生给的圈内底图：`{ imageUrl, points, width, height }`。`points` 是「截图里领地轮廓」的归一化坐标（0..1，左上原点），H5 用它把截图里的轮廓 bbox 对齐到卡面轮廓 bbox（中心对齐、等比、溢出部分被 `clipPath` 裁掉）；`width/height` 是截图像素尺寸，用来算横纵比，缺失时按 `points` bbox 直接铺（兼容老容器）。没有 `map` 就只显示轮廓，开关置灰。

## Bridge

生产优先级：`window.BattleBridge` → `window.H5Pro.invoke` → `BrowserBridge`。

| 方法 | 入参 | 返回 | 超时 |
| --- | --- | --- | --- |
| `ready` | — | `{platform, containerVersion, safeArea, theme}` | 3s |
| `battle.get` | `{territoryId}` | DTO | 8s |
| `battle.map` | `{territoryId}` | `{imageUrl, points, width, height}` 或 `null` | 5s |
| `capture.export` | `{selector, rect, format, width, height, cssWidth, cssHeight, scale, background}` | `{dataUrl, width, height}` | 12s |
| `save.image` | `{dataUrl}` | `{saved}` | 8s |
| `share.image` | `{dataUrl, text}` | `{shared}` | 10s |
| `openNative` | `{route}` | `{ok}` | 5s |
| `track` | `{event, props}` | — | 不阻断 |

`capture.export` 由原生对 H5 容器截图：容器按 `selector` 找到卡面，按 `rect` 裁切，输出 `width×height` PNG。H5 只传参数，不参与像素合成。浏览器 `foreignObject` 兜底只用于预览/自动化验收，不保证覆盖所有 WebView、字体与外链图片；真机验收以原生导出为准。

## 导出时序

1. `document.fonts.ready` + 卡面内图片加载（最多等 1.2s）。
2. 加 `.is-exporting`，停扫描线/脉冲/虚线动画。
3. 调 `capture.export`；比例 3:4=1080×1440、9:16=1080×1920、1:1=1080×1080。
4. 失败重试 2 次（160ms/320ms 退避）；仍失败回错误码。
5. 成功后 `save.image` 或 `share.image`。

## H5Pro 容器接入

1. 容器注入 `window.BattleBridge`（推荐）或 `window.H5Pro`。
2. `battle.get` 走服务端结算数据；`areaM2`、`revision`、`acquiredAt` 以服务端为准。
3. 容器实现 `capture.export`：WebView/ArkWeb 截图 → 按 CSS 像素 × DPR 裁切 → PNG dataURL。
4. 分享/保存走系统能力；H5 不直接调 IAP，不拼支付参数。
5. 页面路由：`index.html?id=<territoryId>`；分享页 `share.html?id=<territoryId>&format=9:16`。

## 测试

```bash
node --test test/model.test.mjs
```

覆盖：归一化、外环提取、稳定编号、投影/界址点、周长单调。浏览器视觉用设计工作台 `check_design` / `look_design`。

## 已知边界

- 浏览器 `file://` 下 `capture.export` 可能因 CSS fetch 失败；用静态服务器或原生容器。
- 分享页 SIGNAL 为默认视觉；BLUEPRINT 仅战报页卡面切换，分享统一用高对比 SIGNAL。
- 战报号取 `territoryId` 的编号段（`T-0042-7A → 042`），无编号段时退回稳定哈希。
- 圈内地图未接入时开关禁用，只显示轮廓；不拿假地图冒充。
