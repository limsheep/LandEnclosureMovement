# 圈地运动 · 产品文档版本管理

> 本目录管理 **PRD / UX 的产品版本**；App 构建版本见根目录 [VERSIONING.md](../VERSIONING.md)。两者不是一套版本号：PRD v2.0 可以由 App 1.x 分批实现。

## 当前与下一版

| 版本 | 状态 | 文档 | 对应 |
| --- | --- | --- | --- |
| **v2.2「精工」** | PRD/UX 已评审（根目录当前版）；App 2.2.0 已发布（A 档） | [PRD.md](./PRD.md) · [UX.md](./UX.md) · [开发计划](../2.2-PLAN.md) · [发布说明](./releases/2.2.0.md) | App 2.2.0（2002000） |
| v2.1「手感」 | 已归档 | [versions/v2.1/](./versions/v2.1/) | App 2.1.0 |
| v2.0「制图局」 | 已归档 | [versions/v2.0/](./versions/v2.0/) | App 1.x / 2.0.0 |
| v3.0 商业模型 v0.4 | 已评审；会员/积分待评审 | [drafts/3.0/BUSINESS.md](./drafts/3.0/BUSINESS.md) | 尚未进入 3.0 PRD/UX |
| v3.0 会员/积分 v0.5 | 草案，待评审 | [drafts/3.0/MEMBER-POINTS.md](./drafts/3.0/MEMBER-POINTS.md) | 会员特性、墨水积分、兑换体验会员 |
| v3.0 会员 H5Pro v0.1 | 草案，待评审 | [drafts/3.0/MEMBER-H5PRO.md](./drafts/3.0/MEMBER-H5PRO.md) | 会员 UI 跨端交付架构 |
| v3.0 会员 UX v0.1 | 草案，待评审 | [drafts/3.0/MEMBER-UX.md](./drafts/3.0/MEMBER-UX.md) | 8 类基础页 + 6 类作品页 FR/UX/状态/文案 |
| v3.0 会员 UX 高保真 | 原型，待评审 | [design/member-ux/](../design/member-ux/member-center.html) | 21 类会员页 390×844 深色高保真，含支付/分享/作品/城市/印刷/取消闭环；城市灯光图支持下钻市级地图 |
| v3.0 实现状态 | 开发中 | [drafts/3.0/IMPLEMENTATION-STATUS.md](./drafts/3.0/IMPLEMENTATION-STATUS.md) | 服务端/鸿蒙/Android 实现进度、产物与外部阻塞 |
| v3.0 战报 H5Pro v0.1 | 草案，待评审 | [drafts/3.0/BATTLE-H5PRO.md](./drafts/3.0/BATTLE-H5PRO.md) · [design/battle-report/](../design/battle-report/battle-report.html) | 战报/分享卡 H5Pro + SIGNAL/BLUEPRINT 高保真 |
| v0.9（v1 规范） | 已归档 | [versions/v0.9/](./versions/v0.9/) | App 1.0.x |

## 目录约定

```
prd/
├── README.md                 本文件：版本策略与索引
├── PRD.md                    当前版本产品需求
├── UX.md                     当前版本交互与界面
├── CHANGELOG.md              产品文档变更记录
├── REVIEW-v1.md              v1 体验评价（历史输入，不随版本覆盖）
├── versions/                 已冻结的历史版本，只读
│   ├── v0.9/
│   │   ├── PRD.md
│   │   ├── UX.md
│   │   ├── README.md
│   │   └── meta.json
│   ├── v2.0/
│   │   ├── PRD.md
│   │   ├── UX.md
│   │   ├── README.md
│   │   └── meta.json
│   └── v2.1/
│       ├── PRD.md
│       ├── UX.md
│       ├── README.md
│       └── meta.json
├── drafts/                   下一版本草案（未定稿）
│   └── 3.0/
│       ├── BUSINESS.md       v0.4 当前：¥3 支持者会员 + 打赏 + 增值服务
│       ├── MEMBER-POINTS.md  v0.5 草案：会员特性细化 + 墨水积分闭环
│       ├── MEMBER-H5PRO.md   v0.1 草案：会员 UI H5Pro 跨端架构
│       ├── MEMBER-UX.md      v0.1 草案：8 类基础页 + 6 类作品页 PRD/UX
│       ├── BATTLE-H5PRO.md   v0.1 草案：战报页/分享卡 H5Pro 重构
│       ├── BUSINESS-v0.3.md  v0.3 历史：¥5 会员 + 增值服务
│       ├── BUSINESS-v0.2.md  v0.2 历史：¥3 + 打赏
│       ├── BUSINESS-v0.1.md  v0.1 历史：Plus/Pro
│       └── roi-tables.md     ROI 计算表（脚本生成）
├── releases/                 已发布/候选版本的对外说明
│   └── 2.2.0.md              2.2.0 发布候选：更新、已知问题、回滚
└── tools/
    ├── archive-version.mjs   归档脚本
    └── roi-3.0.mjs           3.0 ROI 计算脚本
```

## 版本规则

1. **根目录只放当前版本。** `PRD.md` / `UX.md` 永远是最新已评审或正在评审的版本；历史版本一律进 `versions/`。
2. **大版本启动前先冻结。** v2.0、v2.1 已归档；开始 v3.0 设计前，先把 v2.1 原样保留在 `versions/`，归档后不再修改，修订走新的 patch 目录。
3. **草案不冒充正式版。** 未评审内容放 `drafts/vX.Y/`，标题与状态必须写「草案 / 待评审」；评审通过后才提升到根目录。
4. **PRD 与 UX 成对归档。** 同一快照必须同时包含 `PRD.md` 与 `UX.md`；只改一份也要整对归档，避免规则与交互对不上。
5. **快照不可变。** 归档目录只读；错别字、补充说明走新的 patch 版本（如 v2.0.1），不回头改历史。
6. **版本号只表达产品方向。** `vMAJOR.MINOR`：MAJOR 是产品形态/商业模式的代际（v2 → v3），MINOR 是一个可评审的功能批次。App 的 `1.4.3` 与 PRD 的 `v2.0` 是两套编号。
7. **每次评审留下元数据。** `meta.json` 记录状态、日期、来源 commit、文件哈希、归档说明；评审结论写进 `CHANGELOG.md`。
8. **历史可查。** 任何大版本演进都必须能从 `versions/` 找到上一版的完整 PRD/UX，而不是只看 git diff。

## 操作

### 归档当前版本

```powershell
node prd\tools\archive-version.mjs 2.0 --status "已评审" --note "2.0 制图局定稿"
```

生成 `prd/versions/v2.0/`，包含 `PRD.md`、`UX.md`、`meta.json`。目标已存在时脚本会拒绝；确需覆盖加 `--force`，但**不要覆盖已评审的历史快照**。

### 从历史提交归档

```powershell
node prd\tools\archive-version.mjs 0.9 --from-git 611de03 --status "已评审（历史）" --note "v1 规范"
```

适合补录没有及时归档的旧版本。

### 查看历史

- 直接打开 `prd/versions/v0.9/PRD.md` / `UX.md`；
- 或 `git show <commit>:prd/PRD.md`；
- 每个快照的 `meta.json` 有来源 commit 与哈希，可校验完整性。

### 提升草案（以 v2.1 为例，已完成）

1. 评审 `drafts/2.1/` 的 PRD/UX；
2. 评审通过后，把两份文档提升为根目录 `PRD.md` / `UX.md`，状态改「已评审」；
3. 运行归档脚本生成 `versions/v2.1/`；v2.0 快照已在 `versions/v2.0/`；
4. 更新本文件「当前与下一版」与版本索引；
5. 在 `CHANGELOG.md` 记录 2.1 的日期、范围、评审结论；
6. 删除 `drafts/2.1/`，避免「已评审草案」继续留在 drafts。

下一版仍按同样流程：先评审 `drafts/vX.Y/`，通过后提升并归档。

## 版本索引

| 版本 | 日期 | 状态 | 主题 | 快照 |
| --- | --- | --- | --- | --- |
| v0.9 | 2026-12-02 | 已评审（历史） | v1：三层领地、结算、覆盖、榜单 | [v0.9](./versions/v0.9/) |
| v2.0 | 2026-12-03 | 已评审 | 制图局：仪式、领地人格、赛季、战报 | [v2.0](./versions/v2.0/) |
| v2.1 | 2026-12-05 | 已评审 | 手感：三材质、12 项交互、外观设置 | [v2.1](./versions/v2.1/) |
| v3.0 | 2026-12-08 | 草案 | ¥3 支持者会员 + 打赏 + 灯光图/周月季报（v0.4）；会员特性/墨水积分 v0.5；会员 UI H5Pro 跨端 v0.1；会员页面 PRD/UX v0.1；会员特性高保真 21 页；战报 H5Pro/SIGNAL/BLUEPRINT v0.1 | [BUSINESS.md](./drafts/3.0/BUSINESS.md) · [MEMBER-POINTS.md](./drafts/3.0/MEMBER-POINTS.md) · [MEMBER-H5PRO.md](./drafts/3.0/MEMBER-H5PRO.md) · [MEMBER-UX.md](./drafts/3.0/MEMBER-UX.md) · [BATTLE-H5PRO.md](./drafts/3.0/BATTLE-H5PRO.md) |

## 归档检查清单

- [ ] 根目录 PRD/UX 的状态与日期已更新。
- [ ] `meta.json` 的 `sourceCommit` / `dirty` / 哈希正确。
- [ ] `versions/vX.Y/` 两份文档齐全。
- [ ] `README.md` 索引与 `CHANGELOG.md` 已更新。
- [ ] 旧版本的链接仍可打开。
- [ ] 没有把草案提升为正式版而未评审。
