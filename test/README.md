# 圈地运动 · 体验测试

`/test` 是 APP 体验功能的自动化测试与发布门禁。它从三个角度验证体验：

1. **客户端逻辑**：直接把 `code/harmony/entry/src/main/ets/common/*.ets` 转成可执行的 TypeScript
   模块，验证文案、数字格式、收口提示、坐标与视觉 token。没有设备也能跑。
2. **体验链路**：真实 HTTP 服务端 + 真实结算，按用户旅程验证地图、开始、运动、结算、
   记录、榜单、通知、账号、断网重试与启动持久化。
3. **源码契约 + 真机冒烟**：权限、页面注册、无障碍旁白、文案集中、起终点标记等结构约束；
   可选地用 hdc 启动真机 App，dump 布局断言登录页 / 地图页关键文案。

## 快速开始

```powershell
cd E:\yang\2026\dsh\LandEnclosureMovement

node test/run-all.mjs              # 全部自动化用例（默认不含真机）
node test/run-all.mjs --gate       # 发布门禁（等价；LE_TEST_DEVICE=1 时含真机）
node test/run-all.mjs --device     # 额外跑真机 UI 冒烟（DEV-01~05）
node test/run-all.mjs --only=experience,contract
node test/run-all.mjs --list
```

也可以从仓库根：

```powershell
npm test
npm run test:gate
npm run test:device
```

Windows 上如果提示“禁止运行 npm.ps1”（执行策略限制），改用 `npm.cmd test`、
`npm.cmd run test:gate`。

要求 Node **22.7+**（客户端 `.ets` 逻辑用 `--experimental-transform-types` 运行）。
不安装任何第三方依赖；服务端测试复用 `code/server` 的 `node:test`。

## 目录

```
test/
├── run-all.mjs             总入口 / 发布门禁
├── README.md
├── cases/
│   ├── CASES.md            用例目录（CL-* / EXP-* / DEV-* / MAN-*）
│   └── RELEASE-CHECKLIST.md 发布前人工验收清单
├── client-logic/           客户端纯逻辑：format / copy / closure / geometry / theme / feedback-labels
├── experience/             体验链路：journey / map / start / workout / settlement / p0 /
│                            records / records-cloud / leaderboard / notifications /
│                            feedback / version / avatar / naming / account / network / boot
├── contract/               源码契约：权限、隐私、导航、文案、无障碍、关键接线
├── device/                 真机 UI 冒烟（hdc）
├── lib/                    测试夹具（服务端、轨迹、.ets 转译、源码读取）
├── tools/check-cases.mjs   用例映射检查
└── .tmp/                   运行期临时文件与报告（已 gitignore）
```

## 门禁套件

`run-all.mjs --gate` 依次执行：

| 套件 | 命令 | 证明 |
| --- | --- | --- |
| server | `node --test code/server/test/*.test.js` | PRD 13 节规则、接口、华为验签 |
| client-logic | `node --experimental-transform-types --test test/client-logic/*.test.mjs` | 文案与格式逐字一致、收口提示、几何、反馈标签、版本号 |
| experience | `node --test test/experience/*.test.mjs` | 真实用户旅程端到端（含 2.0 P0、反馈、版本、头像） |
| contract | `node --test test/contract/*.test.mjs` | 权限/导航/文案集中/旁白/接线 |
| cases | `node test/tools/check-cases.mjs` | CASES.md ↔ 测试 ↔ 发布清单一致 |

报告写入 `test/.tmp/report-latest.json`。任一失败即退出码 1。

## 维护规则（必须遵守）

1. **体验改动**（页面结构、交互流程、文案、视觉 token、阈值提示）：
   - 改 `CASES.md` 对应用例的预期；
   - 更新 `client-logic` / `experience` / `contract` 里对应用例；
   - 新增体验点必须新增用例 ID，不允许只改实现。
2. **纯问题修复**（bug fix）：
   - 必须补一条**回归用例**，用例 ID 放进 `CASES.md`；
   - 修复必须让全量门禁保持绿色，不允许“先跳过、上线后补”。
3. **用例 ID 规则**：
   - `CL-*` 客户端纯逻辑；`EXP-*` 体验链路与源码契约；`DEV-*` 真机自动化；`MAN-*` 人工。
   - ID 必须同时出现在 `CASES.md` 和测试代码的 `test('ID …')` 中；
   - `test/tools/check-cases.mjs` 会强制校验，缺失或重复都会失败。
4. **发布 / 部署**：
   - `deploy/start.ps1` 与 `deploy/prod/deploy.ps1` 默认先跑 `--gate`，失败即中止；
   - 真机清单 `RELEASE-CHECKLIST.md` 必须逐项确认；
   - 自动化门禁不通过，不允许发布。

## 真机 UI 冒烟

默认跳过；需要连接 HarmonyOS 设备并已安装 `com.landenclosure.app`：

```powershell
node test/run-all.mjs --device
# 或单独跑
node test/device/ui-smoke.mjs --require-device --screenshot
```

hdc 查找顺序：`$env:HDC_PATH` → PATH → DevEco Studio 默认安装目录。
脚本只冷启动 App、dump 布局、断言文案，不点击、不产生领地数据。
DEV-01（未登录登录页）、DEV-02（已登录地图页 + 2.0 图例/比例尺）按当前登录态二选一执行；
已登录时继续点击「我的」与「问题与建议」，验证 DEV-04/DEV-05；DEV-03 检查进程存活。
脚本结束时会 force-stop App。

## 用例覆盖概览

- 201 条自动化用例（含 5 条真机 UI 冒烟）+ 21 条真机人工用例，覆盖 UX 2.0 开场手册、
  地图图例/比例尺、领地命名/编年史、反馈（提交/我的反馈/详情/后台）、版本、头像、
  2.0 P0 地基（D8/D9、结算限流、速度交叉校验、8s 超时、记录云端分页），以及 v1 的
  UX 第 8 节全部文案、PRD 13 节验收 1–12、三层隔离、覆盖/整块划转/合并、
  五种未发放原因、通知、榜单、注销、断网补传、启动持久化、权限与无障碍结构。
- 无法自动化的部分（真实华为账号、系统授权弹窗、锁屏后台、华为地图渲染、
  深色模式/大字号观感）在 `RELEASE-CHECKLIST.md` 里逐项确认。

## 已知约束

- 客户端 `common/*.ets` 用 Node 类型擦除执行；如果以后这些文件引入 ArkUI 装饰器或
  `@kit` 依赖，需要把纯逻辑继续留在 `common/`，否则本套件会失败。
- 体验链路使用进程内真实 HTTP 服务；`experience/boot.test.mjs` 额外验证
  `node src/server.js` 真实进程与重启持久化。
- 服务端是 v1 单进程 JSON 快照，体验用例不覆盖多实例并发（见 `deploy/README.md`）。
