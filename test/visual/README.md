# 2.2 视觉基线

72 张 = 12 个固定页面 × 3 套主题 × 2 种明暗。`matrix.mjs` 是唯一清单，页面或主题变更必须先改它。

## 抓一张

1. 设备装当前 HAP。
2. 人工把 App 调到目标页面、主题、明暗。抓图脚本不伪造页面状态。
3. 运行：

```powershell
node test/visual/capture.mjs --name map-liquid_glass-light
```

文件名可省略 `.jpg`；输出到 `test/visual/baselines/`。

## 查看与准出

```powershell
npm run visual:list
npm run visual:check
node test/visual/check.mjs --require-all
```

`--require-all` 在缺图时退出 1，准出阶段使用；日常只报告。

## 当前状态

- 工具与 72 矩阵已落，契约用例 `EXP-VIS-01/02` 守护清单和工具。
- 已抓 1/72：`map-liquid_glass-light.jpg`。
- 其余 71 张需要逐页、逐主题、逐明暗人工走查后抓取；不以一张图代表全套。
