# 战报 H5Pro 新版设计（SIGNAL / BLUEPRINT）

> 高保真设计稿；对应 [BATTLE-H5PRO.md](../../prd/drafts/3.0/BATTLE-H5PRO.md)。
> 画幅 390×844（成员页外壳），卡面 360×480（3:4），分享卡 360×640（9:16）。

## 屏

| 文件 | 内容 |
| --- | --- |
| `battle-report.html` | SIGNAL 默认战报：近黑 + 酸性信号绿 + 扫描线 + 发光轮廓 + 巨号面积 |
| `battle-blueprint.html` | BLUEPRINT 测绘图版：纸白网格 + 深绿界址线 + 图幅/基准/界址点条 |
| `battle-share.html` | 9:16 分享故事卡：品牌、领地、面积、轮廓、统计、分享格式 |

## 视觉

- **SIGNAL**：`#08120c` 底、`#c8ff4d` 信号绿、`#ffb25c` 琥珀、`#6fe7d8` 冷青；等宽字 + 宋体大数；不是霓虹赛博，是“夜间测绘终端”。
- **BLUEPRINT**：`#f2f6f3` 纸白、`#0a4a3a` 深绿、`#9bb3a7` 网格；测绘档案感。
- 数据：`areaM2` 服务端面积；周长球面近似；战报号由 territoryId 派生；昵称可关；不画轨迹点/精确坐标。

## 检查

- `check_design` 三屏通过（390×844）。
- 最小字号 ≥10；点击区 ≥44；卡面文字无裁切/重叠；页内跳转可用。

## 文件

- `tokens.css`：颜色/字号/间距/圆角/动效 token
- `battle.css`：卡面、SIGNAL/BLUEPRINT、分享卡、按钮/开关/chips
- `icons.svg`：tabler 线性图标
- `battle-report.html` / `battle-blueprint.html` / `battle-share.html`
