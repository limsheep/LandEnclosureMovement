# 圈地运动 · APP 体验测试用例

本目录是 APP 体验功能的测试资产。**体验改动必须同步改用例；纯问题修复必须补一条回归用例。
每次发布或部署前，`node test/run-all.mjs --gate` 必须全绿。**

- 自动化用例：`CL-*`（客户端纯逻辑）、`EXP-*`（服务端接口 / 客户端源码契约）、`DEV-*`（真机 UI 冒烟）
- 人工用例：`MAN-*`，发布前按 [RELEASE-CHECKLIST.md](./RELEASE-CHECKLIST.md) 在真机走一遍
- 自动化执行入口：`test/run-all.mjs`；说明见 [../README.md](../README.md)
- 用例 ID 必须同时出现在本文件与测试代码的 `test('ID …')` 中；`test/tools/check-cases.mjs` 会强制校验

## 1. 自动化层级

| 层级 | 目录 | 能证明什么 |
| --- | --- | --- |
| 客户端逻辑 | `test/client-logic/` | 直接执行 `common/Format.ets`、`Copy.ets`、`Closure.ets`、`Geo.ets`、`Coord.ets`、`Theme.ets`、`FeedbackLabels.ets`、`Version.ets`：文案、数字格式、收口提示、坐标、反馈标签与版本号 |
| 体验链路 | `test/experience/` | 真实 HTTP 服务端 + 真实结算：登录、开场、地图、开始、运动、结算、2.0 P0、记录、榜单、通知、反馈、版本、头像、账号、网络、启动 |
| 源码契约 | `test/contract/` | 权限、隐私说明、页面注册、底部导航、文案集中、无障碍旁白、起终点标记、离线重试等结构约束 |
| 真机冒烟 | `test/device/` | 通过 hdc 启动 App，dump 布局，断言登录页 / 地图页关键文案与进程存活（可选，默认跳过） |

## 2. 登录与账号

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-AUTH-01 | 开发登录建号 | 返回 token、昵称、6 位短号；/me 可读，短号不再变化 | 是（experience/account） |
| EXP-AUTH-02 | 华为登录不带 code | 400 INVALID_ARGUMENT，提示含 code | 是 |
| EXP-AUTH-03 | 华为 idToken 验签失败 | 401 AUTH_FAILED，文案可直接提示 | 是 |
| EXP-AUTH-04 | 昵称 1 字 / 17 字 / 首尾空格 / 16 字 | 越界 400；空格被 trim；16 字可保存；PATCH 与 POST 别名一致 | 是 |
| EXP-AUTH-05 | 退出登录后再请求 | token 立即失效，401 UNAUTHORIZED | 是 |
| EXP-AUTH-06 | 注销账号 | 领地变无主、记录/账本/通知/榜单清除；旧 token 失效；他人领地不受影响 | 是 |
| EXP-AUTH-07 | 新用户读取 /me | 三个运动层键都在，统计字段类型正确，city 为 null | 是 |
| EXP-AUTH-08 | 生产模式关闭开发登录 | POST /auth/dev 返回 404 NOT_FOUND | 是 |
| EXP-AUTH-09 | 华为登录失败提示 | 不吞 Account Kit 错误码：签名证书未登记 / client_id 不匹配 / 网络异常（1001502005）都给出可执行建议，未知码也带码；网络失败不清登录态，401 才失效 | 是（contract/source） |
| MAN-01 | 真机华为账号登录成功 | 进入地图，昵称/短号正确 | 人工 |
| MAN-02 | 取消华为账号登录 | 留在登录页，提示“需要华为账号才能把领地记到你名下” | 人工 |

## 3. 地图

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-MAP-01 | 新用户打开地图 | 空领地列表、truncated=false，地图仍可浏览 | 是（experience/map） |
| EXP-MAP-02 | 切换跑步/骑行/步行 | 每层只返回该层领地，面积各自正确 | 是 |
| EXP-MAP-03 | 缩放 11 → 12 | 低于 12 只返回 ≥0.05 km²；到 12 后小领地也可见 | 是 |
| EXP-MAP-04 | 视野过滤与排序 | 只返回 bbox 内；面积大的排前面；远处视野为空 | 是 |
| EXP-MAP-05 | 视野内超过 300 块 | 返回 300 块且 truncated=true（客户端提示放大地图） | 是 |
| EXP-MAP-06 | 点选领地看详情 | 层、主人昵称 + 短号、面积、成为主人时间、MultiPolygon | 是 |
| EXP-MAP-07 | 放弃别人的领地 | 403 FORBIDDEN，提示只能放弃自己的领地 | 是 |
| EXP-MAP-08 | 放弃自己的领地 | 变无主，不退回上一任；统计与地图同步 | 是 |
| EXP-MAP-09 | 他人进行中轨迹 | 不出现在别人地图；轨迹点只有本人能看 | 是 |
| EXP-MAP-10 | 同一范围三层 | 跑步/骑行/步行可各有一位主人，互不影响 | 是 |
| EXP-MAP-11 | 领地请求失败 | 先画缓存；顶部“领地没有更新 + 重试”，不遮地图 | 是（contract/source） |
| MAN-09 | 真机地图渲染 | 三层颜色、自己 0.32/他人 0.16 填充、自己的“我”字标记、轨迹 4vp、绿起点红终点 | 人工 |

## 2.0 开场与地图（2.0.0-alpha1）

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-ONBOARD-01 | 开场手册 3 屏 | 三屏文案、步骤点、“跳过”、最后一步“开始制图” | 是（contract/two-oh） |
| EXP-ONBOARD-02 | 开场手册展示时机 | 仅登录前展示；完成/跳过写入 onboardingDone 并持久化；已登录用户不拦截 | 是 |
| EXP-MAP-12 | 地图图例 | 我的 / 他人 / 待确认三项，颜色与层色、次墨、待确认色一致 | 是 |
| EXP-MAP-13 | 地图比例尺 | 相机就绪与 idle 时更新；nice 距离 10 m–10 km；线长 = 距离 / 米每像素 | 是 |
| MAN-16 | 真机开场手册 | 新安装/清数据后出现 3 屏；跳过与完成都持久化；再次打开不再出现 | 人工 |
| MAN-17 | 真机图例与比例尺 | 图例三项可读；缩放后比例尺距离与线长变化；深色模式仍可读 | 人工 |

## 2.0 领地名片与编年史

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-NAME-01 | 领地命名 | 2–8 字保存成功；territoryId/lineage 不变；revision 递增；写入 renamed 编年史 | 是（experience/naming） |
| EXP-NAME-02 | 命名校验 | 1 字/9 字/空白/非字符串 400；2 字与 8 字边界可保存；首尾空格被 trim | 是 |
| EXP-NAME-03 | 命名权限 | 非本人 403「只能给自己的领地命名」；不存在 404；未登录 401 | 是 |
| EXP-NAME-04 | 改名冷却 | 7 天内再次改名 429 RENAME_COOLDOWN；同名保存幂等；7 天后可再改 | 是 |
| EXP-NAME-05 | 名字与编年史公开 | 整块划转保留名字；新主人与公众都能看到 name / renamedAt / lineageEvents | 是 |
| EXP-NAME-06 | 领地名片接线 | 未命名领地/命名/改名、2–8 字提示、编年史事件、ApiClient 改名接口 | 是（contract/two-oh） |
| MAN-21 | 真机领地名片 | 点选领地可命名/改名；2–8 字校验；编年史显示改名/划转；整块被夺后名字保留 | 人工 |

## 4. 开始运动

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-START-01 | 点击开始 | 创建 active 会话并返回；列表可见；进行中不计入完成次数 | 是（experience/start） |
| EXP-START-02 | 已有进行中再开始 | 409 SESSION_ACTIVE「还有一次运动没有结束」；结束后可开下一场 | 是 |
| EXP-START-03 | 运动中换运动层 | 409；结束后不能补点/暂停 | 是 |
| EXP-START-04 | 非法运动层 | 400 INVALID_ARGUMENT，提示 run/ride/walk | 是 |
| EXP-START-05 | 未登录开始/看地图 | 401 UNAUTHORIZED；失效 token 同样 401 | 是 |
| EXP-PRIV-03 | 开始前权限流程 | 未授权先展示应用内说明（继续/稍后）；首次开始展示后台说明（允许并开始/仅在打开时记录） | 是（contract/source） |
| MAN-03 | 真机首次定位授权/拒绝 | 系统弹窗前有说明；拒绝后地图顶部“还不能记录轨迹。去设置” | 人工 |
| MAN-04 | 真机后台定位说明 | 锁屏后继续记录，系统常驻通知存在 | 人工 |

## 5. 运动中

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-WORK-01 | 跑步 / 骑行运动数据 | 跑步给配速、速度为空；骑行给 km/h、配速为空；距离时长正确 | 是（experience/workout） |
| EXP-WORK-02 | 暂停 → 继续 → 结束 | 记录不中断，正常结算；结束后不能再暂停 | 是 |
| EXP-WORK-03 | 暂停 60 秒后继续 | 缺口不连成边，同一圈不闭合，记录仍保存 | 是 |
| EXP-WORK-04 | 重复上传同一批点 | accepted=0、nextSeq 不变；内容冲突/序号跳变 400 LOCATION_INVALID | 是 |
| EXP-WORK-05 | 非法轨迹点 | 纬度越界、精度/速度为负、时间倒序均 400 LOCATION_INVALID | 是 |
| EXP-WORK-06 | 未回到起点附近就结束 | 保存记录，不新增领地，reason 含“未闭合” | 是 |
| EXP-TRACK-01 | 起终点标记 | start.png/end.png 存在；轨迹画起点绿、终点红；终点跟随最新定位 | 是（contract/source） |
| EXP-TRACK-02 | 收起到地图 | 只 Nav.pop，不暂停不结束；地图出现“正在记录 HH:MM:SS”条 | 是 |
| EXP-TRACK-03 | 进程恢复 | 读取本机 active 会话，提示“上次跑步还在记录，已为你接上” | 是 |
| EXP-TRACK-04 | 自动暂停 | 仅跑步/步行静止 90 秒；骑行不自动暂停；暂停触发一次震动 | 是 |
| EXP-TRACK-05 | 开始不静默失败 | 活跃/启动中抛出原因；残留会话清理后继续 | 是（contract/source） |
| MAN-05 | 真机杀进程后恢复 | 同一次运动继续，已记录距离还在 | 人工 |
| MAN-07 | 运动中系统通知 | 常驻不可清除；暂停标题变化；点按回到运动中 | 人工 |
| MAN-13 | 动效与震动 | 进入闭合阈值/自动暂停/发放成功各一次短震动；分段 200ms、弹层 240ms | 人工 |

## 6. 结算

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-SETTLE-01 | 首次闭合发放 | result=granted；净增=新绘面积；layerTotal；MultiPolygon 几何 | 是（experience/settlement） |
| EXP-SETTLE-02 | 部分覆盖 | 相交归新用户；gainedFromOthers；原主收到部分失去通知 | 是 |
| EXP-SETTLE-03 | 覆盖 95% 及以上 | transferredWholeCount=1；原主面积清零并收到整块失去通知 | 是 |
| EXP-SETTLE-04 | 与自己领地相距 3 m 内 | 合并为一条领地，面积不重复 | 是 |
| EXP-SETTLE-05 | 时长不足 60 秒 | too_short；保存记录；不发放 | 是 |
| EXP-SETTLE-06 | 面积不足 | too_small；保存记录；不发放 | 是 |
| EXP-SETTLE-07 | 超出单次上限 | too_big；保存记录；不发放 | 是 |
| EXP-SETTLE-08 | 速度不符 | 三层各自校验；只保留记录 | 是 |
| EXP-SETTLE-09 | 未闭合 | open；reason 明确；geometry=null | 是 |
| EXP-SETTLE-10 | 同一会话重复 finish | 返回第一次结果；面积与账本只记一次 | 是 |
| EXP-SETTLE-11 | 离线补传 | finish 携带全部点列一次结算；重试幂等 | 是 |
| EXP-SETTLE-12 | 未发放原因文案 | 时长/面积/上限/速度四类中文原因与服务端一致 | 是 |
| CL-COPY-08~10 | 结算页标题与补充句 | 确认中/已发放/未发放/等待同步标题；来自他人、合并、当前总值 | 是（client-logic/copy） |
| MAN-14 | 真机飞行模式结束再恢复 | 结算页“网络恢复后确认领地”；联网后自动补结算一次 | 人工 |

## 2.0 P0 地基（1.2.1–1.2.5）

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-P0-01 | D8 碎片 1 m² | 被切出的 50 m² 碎片仍归原主；失去面积不超过实际相交面积 | 是（experience/p0） |
| EXP-P0-02 | D9 部分失去 | territoryId / lineageId 不变，revision 递增，acquiredAt 不变 | 是 |
| EXP-P0-03 | D9 整块划转 | 只换主人，id / lineage 保留，revision 递增；原主账本 whole_lost | 是 |
| EXP-P0-04 | D9 合并 | 存续领地 id / lineage 保留，revision 递增，只保留一条领地 | 是 |
| EXP-P0-05 | 结算限流 | 第 7 次 429 SETTLE_RATE_LIMIT；已结束会话幂等重放不消耗额度 | 是 |
| EXP-P0-06 | 速度/坐标交叉校验 | 上报速度明显快于坐标推算 → 不发放，reason=速度不符合跑步 | 是 |
| EXP-P0-07 | 结算 8 秒超时 | 504 SETTLE_TIMEOUT「结算超时，记录已保留，请重试」；恢复后重试可发放 | 是 |
| EXP-P0-08 | P0 常量与接线 | 碎片 1 m²、候选 ≤64、8s deadline、revision 递增、交叉校验阈值 | 是（contract/two-oh） |

## 7. 记录

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-REC-01 | 记录列表 | 时间倒序；三层、距离、时长、结果都在；limit 生效 | 是（experience/records） |
| EXP-REC-02 | 记录详情 | 本人轨迹点按序号完整返回 | 是 |
| EXP-REC-03 | 删除记录 | 列表消失；地图领地、统计、账本不变 | 是 |
| EXP-REC-04 | 重复删除 | 404 NOT_FOUND | 是 |
| EXP-REC-05 | 读/删他人记录 | 403 FORBIDDEN，原记录仍在 | 是 |
| EXP-REC-06 | 云端记录分页 | limit / before / hasMore / nextBefore 翻页不重复；非法 before/limit 400 | 是（experience/records-cloud） |
| EXP-REC-07 | 记录云端合并 | 分页拉取、按 serverId 去重、按开始时间倒序，换机后补齐 | 是（contract/two-oh） |
| EXP-REC-08 | 记录筛选刷新 | 切换跑步/骑行/步行、加载更多、结算后结果变化，列表必须重建（分组 ForEach key 含筛选与组内容） | 是（contract/source） |
| EXP-REC-09 | 删除后不被补回 | 删记录写本机墓碑，云端合并跳过；服务端删除失败也不会复活；换账号清墓碑 | 是（contract/source） |
| EXP-REC-10 | 记录本地优先与云端缩略图 | 列表先读本机（运动结束立即出现），云端后台补齐；云端记录用服务端 preview 画缩略图 | 是（contract/two-oh） |
| EXP-REC-11 | 回看轨迹不留断点 | 已结束的记录把暂停/丢星分段连成一条线；运动中仍按分段画（缺口是真的没记录到） | 是（contract/source） |
| EXP-REC-12 | 记录读取失败 | 失败态有解释与重试，不伪装成空记录；首次读取仍显示骨架 | 是（contract/source） |
| EXP-RECLAIM-01 | 精确夺回 | 整块失去时通知里存几何，7 天内新圈按真实多边形求交 ≥50% 才算夺回；老数据退回 bbox | 是（server + contract） |
| EXP-CITY-02 | 城市周报 | /me/city/weekly 汇总本周各城市 gained/lost 与会话数；护照页展示前三个城市 | 是（server + contract + experience） |
| EXP-CITY-01 | 城市印章 | /me/city/stamps 按城市聚合当前持有领地（面积/块数/首次落印）；护照页展示城市与面积 | 是（server + contract + experience） |
| EXP-STAMP-01 | 落印面板 | 结算页印章后分两段浮现「本次影响 N 块领地」与「赛季 +X 分 / 本周第 Y 名」；视觉三段为纸色蒙版（轨迹淡出）、渗墨、印章边缘收紧；减少动效直接终态 | 是（contract/source + experience） |
| EXP-PG-01 | PG 主写 | PG_PRIMARY=1 时启动从 PG 回读、每次保存先 PG 事务后 JSON 快照；PG 失败即失败；无 PG 时行为不变 | 是（contract/source + server） |
| EXP-BATTLE-01 | 战报卡分享 | 战报卡 360×480 vp 按 3 倍截图成 1080×1440；保存到相册与系统分享共用同一张卡；分享不含轨迹点 | 是（contract/source） |
| CL-FMT-11~13 | 记录时间/原因短句 | 今天/昨天/月日/跨年；未发放短句；领地待确认 | 是（client-logic/format） |

## 8. 我的与排行榜

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-MINE-01 | 我的三层统计 | 面积、块数、完成次数、闭合次数、累计获得、距离时长分层正确 | 是（experience/leaderboard） |
| EXP-MINE-02 | 当前面积 vs 历史累计 | 按当前领地面积排序，不按累计获得 | 是 |
| EXP-MINE-03 | 城市榜 / 全国榜 | 城市只含同城；全国跨城市；城市名来自最大领地 | 是 |
| EXP-MINE-04 | 前 100 与本人名次 | 列表最多 100；第 101 名仍返回 me.rank=101 | 是 |
| EXP-MINE-05 | 无领地 | entries 为空、me=null，客户端显示“绕出第一圈后出现在榜上” | 是 |
| EXP-MINE-06 | 名次与三层隔离 | 名次按面积递减；跑步榜不含骑行 | 是 |
| EXP-MINE-07 | 榜单参数非法 | 400 INVALID_ARGUMENT，文案明确 | 是 |

## 9. 通知

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-NOTI-01 | 部分失去通知 | event、面积、对方昵称、bbox、未读数、时间正确 | 是（experience/notifications） |
| EXP-NOTI-02 | 整块失去通知 | event=whole_lost，面积=整块 | 是 |
| EXP-NOTI-03 | 标已读 | 未读数减一；刷新后仍已读；重复幂等；他人 403 | 是 |
| EXP-NOTI-04 | 通知倒序与 limit | 时间倒序；limit 只影响列表不影响未读 | 是 |
| EXP-NOTI-05 | 对方注销 | 历史通知显示“已注销用户” | 是 |
| EXP-NOTI-06 | 进行中轨迹 | 不产生“有人靠近”的通知 | 是 |
| EXP-NOTI-07 | 点通知 | 标已读、切到对应层、框住 bbox；范围失效提示“这块领地后来又变化了” | 是（contract/source） |
| CL-COPY-16 | 通知正文 | 部分/整块两句话与 UX 一致 | 是（client-logic/copy） |
| MAN-08 | 真机被覆盖系统通知 | 可点按进入对应地图范围 | 人工 |

## 2.0 反馈、版本与头像（1.1+）

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-FEEDBACK-01 | 提交问题 | 保存类型/分类/内容/联系方式/版本/设备/日志；我的反馈可见，hasLogs=true | 是（experience/feedback） |
| EXP-FEEDBACK-02 | 提交建议 | 类型/分类正确；不附日志时 hasLogs=false | 是 |
| EXP-FEEDBACK-03 | 反馈校验 | 类型/分类/内容 5–2000/联系方式 200/日志 64KB/未登录均有明确错误 | 是 |
| EXP-FEEDBACK-04 | 反馈限流 | 每小时 30 条，第 31 条 429 FEEDBACK_RATE_LIMIT（提示里带出上限） | 是 |
| EXP-FEEDBACK-05 | 我的反馈 | 按时间倒序；用户之间隔离；他人详情 404 | 是 |
| EXP-FEEDBACK-06 | 反馈后台 | 令牌鉴权、统计、状态/类型/关键词筛选；列表不下发大段日志 | 是 |
| EXP-FEEDBACK-07 | 后台处理 | 状态与答复写入时间线；用户可见答复；adminNote 不外泄；非法更新 400 | 是 |
| EXP-FEEDBACK-08 | 后台页面 | /v1/admin/ui 可打开；未配置 ADMIN_TOKEN 时接口 404 | 是 |
| EXP-FEEDBACK-09 | 删除反馈 | 用户列表与详情同步消失 | 是 |
| EXP-FEEDBACK-10 | 反馈入口与导航 | 「我的」有“问题与建议”；三个反馈页面都注册 | 是（contract/two-oh） |
| EXP-FEEDBACK-11 | 反馈页面文案 | 提交/成功/我的反馈/详情/时间线/错误空态完整 | 是 |
| EXP-FEEDBACK-12 | 联系方式回填 | 成功提交后记住联系方式并持久化，下次打开反馈页自动带出；失败不记 | 是（contract/two-oh） |
| EXP-FEEDBACK-13 | 反馈截图 | 客户端可选最多 3 张、压到长边 1280 上传；服务端校验类型/大小/张数并落盘；后台用令牌查看；删反馈清文件 | 是（contract/two-oh + server） |
| EXP-FEEDBACK-14 | 后台一键导出 | 后台工具栏「导出 Excel」按当前筛选条件导出 xlsx（明细 + 统计两张表），令牌走请求头；空表也能打开；服务端自拼 OOXML + zip，不引依赖 | 是（server/xlsx） |
| EXP-FEEDBACK-15 | 后台多选批量处理 | 列表可多选（全选/单选），一次改状态并可写同一条答复；单条与批量共用同一套校验，最多 200 条，找不到的 id 回在 missing 里不整批失败；用户侧 /me/feedback 能看到新状态与答复 | 是（server/batch） |
| EXP-FEEDBACK-16 | 后台按系统筛选 | 问题与建议后台可按系统筛「鸿蒙 / 安卓」，列表与导出共用同一套条件；其它值返回 400；老反馈没有 platform 时只出现在「全部系统」里 | 是（server/platform） |
| EXP-FEEDBACK-17 | 后台时间显示 | 后台列表、详情与处理进展的时间都按北京时间格式化（不直接显示 ISO 串），空值不显示 | 是（server/platform） |
| EXP-FEEDBACK-18 | 我的反馈行箭头与行高 | 卡片底部行：箭头 16vp 放常驻 20vp 右对齐槽位（flexShrink 0），与「查看详情」间距 8vp、右缘贴卡片 14vp 内边距；「查看详情」用 minHeight 28 + 单行省略，不写死高度；整卡只挂一处 onClick，点箭头/文字/卡片都只进一次详情 | 是（contract/two-oh） |
| EXP-VERSION-01 | 版本接口 | versionName/versionCode/buildNumber/updatedAt/changelog 齐全 | 是（experience/version） |
| EXP-VERSION-02 | changelog 一致性 | 最新条目与当前版本一致，含日期与说明 | 是 |
| EXP-VERSION-03 | 客户端版本展示 | 「我的」底部、反馈页、反馈详情都显示版本 | 是（contract/two-oh） |
| EXP-REL-06 | 版本单一来源 | version.json / Version.ets / app.json5 / 服务端版本 / CHANGELOG 一致 | 是 |
| EXP-AVATAR-01 | 上传头像 | PNG 上传成功；公开可访问；URL 带缓存戳 | 是（experience/avatar） |
| EXP-AVATAR-02 | 头像校验 | 格式/魔数/base64/2 MB/空数据均 400 | 是 |
| EXP-AVATAR-03 | 更换头像 | 新 URL 生效；旧 URL 不再被引用 | 是 |
| EXP-AVATAR-04 | 头像文件名 | 非法文件名与路径穿越 404 | 是 |
| EXP-AVATAR-05 | 注销清理 | 注销后头像文件 404 | 是 |
| EXP-AVATAR-06 | 客户端头像入口 | 相册选择、2 MB 限制、上传/失败提示；ApiClient 走 /me/avatar | 是（contract/two-oh） |
| EXP-AVATAR-07 | 华为登录头像回源 | 只抓 http(s)、限大小、校验文件头；抓回后落到 /v1/avatars，外链不写库 | 是（contract/two-oh + server/avatar-import） |
| EXP-ANDROID-01 | 安卓改名 | 「我的」点头像旁昵称开对话框，2–16 字校验，保存走 /me/nickname 并写回缓存 | 是（contract/android） |
| EXP-ANDROID-02 | 安卓换头像 | 系统相册选图、长边 512/质量 88 压缩后上传 /me/avatar，头像位置显示真实头像 | 是（contract/android） |
| EXP-ANDROID-03 | 两端排行榜头像 | 鸿蒙与安卓排行榜都渲染 avatarUrl，取不到回落到首字；安卓复用 OkHttp 不引图片库 | 是（contract/android） |
| CL-FBL-01~05 | 反馈文案映射 | 状态/状态色/类型/分类/时间与页面一致 | 是（client-logic/feedback-labels） |
| CL-VER-01 | 客户端版本号 | semver、versionCode 公式、buildNumber、更新时间合法 | 是 |
| MAN-18 | 真机反馈全链路 | 我的→问题与建议→提交→我的反馈→详情时间线；后台答复可见 | 人工 |
| MAN-19 | 真机头像 | 相册选择、2 MB 限制、成功/失败提示、重进仍显示 | 人工 |
| MAN-20 | 真机版本展示 | 我的底部、反馈页与 /v1/version 一致 | 人工 |

## 10. 首次旅程与闭环

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-JOURNEY-01 | 登录 → 空地图 → 开始 → 闭合结算 | 只增加跑步层；净增、总值、地图、城市正确 | 是（experience/journey） |
| EXP-JOURNEY-02 | 结算后的记录/详情/榜单一致 | 距离时长、领地详情、城市榜第 1、净增一致 | 是 |
| EXP-JOURNEY-03 | 放弃领地 | 地图/统计/账本同步变化；运动记录保留 | 是 |

## 11. 网络与错误

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-NET-01 | 断网后并发重复提交 | 三份结果一致，只发放一次 | 是（experience/network） |
| EXP-NET-02 | token 缺失/失效/退出 | 401 UNAUTHORIZED，文案可直接提示 | 是 |
| EXP-NET-03 | 全部错误结构 | 恒为 `{ error: { code, message } }` | 是 |
| EXP-NET-04 | 业务错误码 | LOCATION_INVALID/INVALID_ARGUMENT/UNAUTHORIZED/FORBIDDEN/NOT_FOUND/SESSION_ACTIVE | 是 |
| EXP-NET-05 | 未知路由/错误方法 | 也返回 JSON 错误体，客户端不会解析失败 | 是 |
| EXP-NET-06 | 请求体 JSON 损坏 | 400 INVALID_ARGUMENT | 是 |
| EXP-NET-07 | 华为校验服务不可用 | 503 AUTH_UNAVAILABLE | 是 |
| EXP-NET-08 | 视野/列表参数非法 | bbox、zoom、limit 等均 400 | 是 |
| EXP-OFFLINE-01 | 离线待确认 | 结果标 offline、pendingSync/finishPending；网络恢复 retryPending；页面可手动重试 | 是（contract/source） |

## 12. 启动与发布

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-REL-01 | `node src/server.js` 真实启动 | /v1/health ok；开发登录可用；数据文件写入 | 是（experience/boot） |
| EXP-REL-02 | 重启服务 | 账号、领地、记录从数据文件恢复 | 是 |
| EXP-REL-03 | 生产模式 | health 可用，开发登录 404 | 是 |
| EXP-REL-04 | 发布配置 | 开发登录关闭、API_BASE 已配置、client_id 非占位符 | 是（contract/source） |
| EXP-REL-05 | 发布 / 部署门禁 | start.ps1 与 prod/deploy.ps1 先跑 `--gate`，失败中止；npm scripts 可用 | 是（contract/source） |

## 13. 客户端数字、文案与收口逻辑

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| CL-FMT-01~02 | 面积单位 | <10,000 整数平方米 + 千分位；≥10,000 两位平方千米 | 是（client-logic/format） |
| CL-FMT-03 | 带符号面积 | 正数 +、负数 -、零不带符号 | 是 |
| CL-FMT-04 | 距离单位 | <1 km 整数米；≥1 km 两位千米 | 是 |
| CL-FMT-05~06 | 计时与列表时长 | HH:MM:SS / MM:SS / H:MM:SS | 是 |
| CL-FMT-07~10 | 配速与骑行速度 | 无效值占位；跑步步行配速、骑行一位小数 | 是 |
| CL-FMT-11~12 | 日期 | 今天/昨天/月日/跨年；领地中文年月日 | 是 |
| CL-FMT-13 | 未发放短句 | 未闭合/速度不符/超出上限/面积不足/时间太短/轨迹无效/领地待确认 | 是 |
| CL-FMT-14~15 | 层名、按钮、上限文案 | 跑步/骑行/步行、开始跑步…、2 km² 等 | 是 |
| CL-COPY-01~07 | 登录、空态、开始确认、结束确认、状态条优先级 | 与 UX 第 8 节逐字一致 | 是（client-logic/copy） |
| CL-COPY-08~10 | 结算标题/辅助/补充句 | 覆盖全部结果枚举 | 是 |
| CL-COPY-11~19 | 记录、放弃、删除、空态、榜单、通知、权限、注销 | 与 UX 逐字一致 | 是 |
| CL-COPY-20 | 语气 | 所有文案无感叹号 | 是 |
| CL-COPY-21 | 华为登录失败原因 | 按错误码给用户可读原因（未登录账号 / 网络 / 签名 / 配置），不外露错误码，未知码给通用文案 | 是 |
| CL-COPY-22 | 当前无领地的说明 | 圈到过但已失去时写「已失去 X」，不写「去绕一圈」 | 是 |
| CL-CLOSE-01~04 | 收口提示 | 直线不提示；阈值内可收口；3 倍阈值内提示还差 n 米；远处不提示 | 是（client-logic/closure） |
| CL-CLOSE-05~07 | 误闭合保护 | 路径不足/面积不足/自交不误判；三层阈值不同 | 是 |
| CL-CLOSE-08~10 | 分段与恢复 | 暂停分段不跨段闭合；8 字不候选；load 后仍可检测 | 是 |
| CL-GEO-01~05 | 几何 | 距离、面积、点在环内、bbox、简化 | 是（client-logic/geometry） |
| CL-COORD-01~02 | 坐标 | 仅境内偏移；往返误差 <5 m | 是 |
| CL-THEME-01~05 | 视觉 | 颜色/层色/间距/地图样式/深色模式 | 是（client-logic/theme） |
| CL-THEME-06 | 2.4 单材质 token | 液态玻璃 light/dark token 完整；材质与 ID 正确 | 是（client-logic/theme） |
| CL-THEME-07 | 2.4 只有液态玻璃 | 主题库只暴露 GLASS；旧 clay/system ID 也回落到玻璃 | 是（client-logic/theme） |
| CL-THEME-08 | 2.4 深色层色 | 深色层色统一深墨字；玻璃厚度 token 为 #AARRGGBB | 是（client-logic/theme） |
| CL-THEME-09 | 2.4 动效性格 | 液态玻璃固定 motionScale 1.0 / overshoot 0.018 | 是（client-logic/theme） |
| CL-THEME-10 | 2.4 未知主题 | 回退液态玻璃，不崩溃 | 是（client-logic/theme） |
| CL-THEME-11 | 2.4 正文对比度 | 明暗两套正文 ≥7:1、次级 ≥4.5:1、三级 ≥3:1 | 是（client-logic/theme） |
| CL-THEME-12 | 2.4 主题色对比度 | 主题色 ≥3:1、强调文字 ≥4.5:1 | 是（client-logic/theme） |
| CL-THEME-13 | 2.4 层色对比度 | run/ride/walk 与 onRun/onRide/onWalk ≥4.5:1 | 是（client-logic/theme） |
| CL-THEME-14 | 2.4 表面层级 | 画布/卡片/浮起/下沉四档可区分 | 是（client-logic/theme） |
| CL-THEME-15 | 2.4 材质参数 | 卡片 20 / 浮层 ≥28 / 阴影 ≥20 / 描边 ≤2 | 是（client-logic/theme） |

## 13.1 2.1 主题与手感

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-UI-01 | 外观设置 | 2.4 起只留显示项：透明度、动效、标签数量、恢复默认，不再有主题选择 | 是（contract/two-one） |
| EXP-UI-02 | 12 项手感 | 12 个组件存在并接入真实宿主 | 是（contract/two-one） |
| EXP-UI-03 | 主题迁移 | Index 持久化 appearance.* 与 map.labelLimit；默认玻璃 | 是（contract/two-one） |
| EXP-UI-04 | 地图工具 | 汉堡、图例/变化/对手/标签、升级提示 | 是（contract/two-one） |
| EXP-UI-05 | 质感校准台 | 12 项、内部入口、可重放 | 是（contract/two-one） |
| EXP-UI-06 | 结算手感 | 勾选、数字、粒子、减少动效 | 是（contract/two-one） |
| EXP-UI-07 | 骨架/卡组/抽屉 | 记录骨架、悬赏卡组、45/88 抽屉 | 是（contract/two-one） |
| EXP-UI-08 | 玻璃纪律 | 厚度 token、C 档/降低透明度降级 | 是（contract/two-one） |
| EXP-UI-09 | 性能档位 | performanceClass 自动识别，C 档实体表面 | 是（contract/two-one） |
| EXP-UI-10 | P1 页面主题 | 14 个 P1 页面不再直接引用 paper/ink/sheet 资源色 | 是（contract/two-one） |
| EXP-UI-11 | 深色走查 | 校准台可切换日夜，驱动 app.dark | 是（contract/two-one） |
| EXP-UI-12 | 按压回弹 | 按下 0.96，松手弹性回 1，280ms | 是（contract/two-one） |
| EXP-UI-13 | 弹性开关 | 44×26，拖动拉长 1.18，到位回弹 | 是（contract/two-one） |
| EXP-UI-14 | 绘制勾选 | 44 长度路径、dash 偏移动画一笔画出 | 是（contract/two-one） |
| EXP-UI-15 | 波纹已移除 | 分段切换不再跟随触点扩散，校准台不再有波纹演示 | 是（contract/two-one） |
| EXP-UI-16 | 点赞级落印 | 6 颗粒子、360ms 克制动效 | 是（contract/two-one） |
| EXP-UI-17 | 液态滑块 | 圆点、填充、数字共用 progress | 是（contract/two-one） |
| EXP-UI-18 | 缓动数字 | 600ms、三次缓出、最终值精确 | 是（contract/two-one） |
| EXP-UI-19 | 等高骨架 | 行高固定，内容到达不跳版 | 是（contract/two-one） |
| EXP-UI-20 | 3D 翻面 | 透视 1200、背面预旋转、阴影跟随（在质感校准台） | 是（contract/two-one） |
| EXP-UI-21 | 汉堡变形 | 三条线 280ms 变 45° 叉号 | 是（contract/two-one） |
| EXP-UI-22 | 堆叠卡片 | 下一张露边 8vp、顶层透明、滑动补位 | 是（contract/two-one） |
| EXP-UI-23 | 分段抽屉 | 45% → 88% → 45%，纵向手势 | 是（contract/two-one） |
| EXP-UI-24 | 颜色收口 | 页面与通用组件不再写死 2.0 语义色 | 是（contract/two-one） |
| EXP-UI-26 | 字号刻度 | 2.4 起只有 11/12/14/16/18/22/28/40 八档，页面与组件不再写死 fontSize 数字 | 是（contract/two-one） |

## 13.2 2.2 精工地基

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-DS-01 | 设计 token 单一来源 | `design/tokens/2.2.json` 与生成文件逐项同步 | 是（contract/two-two） |
| EXP-DS-02 | 唯一文字入口 | 8 档字阶经 AppText 渲染，页面不自造字号 | 是（contract/two-two） |
| EXP-DS-03 | 唯一图标入口 | 16 个线性图标，页面禁止字符图标 | 是（contract/two-two） |
| EXP-DS-04 | 底部导航 | 图标 + 字阶，高度 64，不再用 ◎/≡/◉ | 是（contract/two-two） |
| EXP-DS-05 | 统一返回 | 24 图标 + 44 触控区，回到上一页 | 是（contract/two-two） |
| EXP-DS-06 | P0 页头 | 地图/记录/我的/赛季/设置使用 H2 字阶，页面无字符图标 | 是（contract/two-two） |
| EXP-DS-07 | 动效入口 | 按压/开关/温和曲线统一，错峰与退出比集中 | 是（contract/two-two） |
| EXP-DS-08 | 主数字 | 运动时长 Display 40 + 等宽数字，结算净得 40 | 是（contract/two-two） |
| EXP-DS-09 | 200% 字号 | 设置行/我的行/主按钮用 minHeight，可随字号长高 | 是（contract/two-two） |
| EXP-DS-10 | 领地名片 | 标题/面积/编年史用字阶，关闭用线性图标 | 是（contract/two-two） |
| EXP-DS-11 | 减少动效 | 主按钮在减少动效下不做按压缩放 | 是（contract/two-two） |
| EXP-DS-12 | 视觉夹具 | 结算页样例可渲染且不写账本 | 是（contract/two-two） |
| EXP-VIS-01 | 视觉矩阵 | 12 页 × 3 主题 × 2 明暗 = 72，命名唯一 | 是（contract/two-two） |
| EXP-VIS-02 | 基线工具 | 抓取、清单、缺失检查可用 | 是（contract/two-two） |
| EXP-MAP-14 | 深色地图 | 系统深色时瓦片压暗，遮罩不拦截手势 | 是（contract/two-two） |
| EXP-MAP-15 | 镜头时长 | 定位/框选 480ms，缩放 180ms，手势可打断 | 是（contract/two-two） |
| EXP-MAP-16 | 标签避让 | 自己的标签优先；按投影矩形避让，越界不画 | 是（contract/two-two） |

## 13.3 2.3 体验修正

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-REC-13 | 记录列表收起没走成圈的短记录 | 距离 < 100 m 或时长 < 30 s 且没拿到领地的记录按月折叠成一行「另有 N 条没走成圈」，点开才展开；拿到领地的记录永不折叠 | 是（contract/two-three） |
| EXP-REC-14 | 记录详情解释未闭合 | 结果是未闭合时补一句原因与做法，不只给一个结论词 | 是（contract/two-three） |
| EXP-MAP-17 | 地图新手提示可关 | 空地盘提示卡右侧有「知道了」，点后按运动类型记住，不再出现 | 是（contract/two-three） |
| EXP-MAP-18 | 开始按钮中文 | 圆形开始按钮显示「开始」，有进行中记录时显示「继续」，不再用 GO 图标 | 是（contract/two-three） |
| EXP-CITY-03 | 城市战绩未成圈 | 有运动次数但没有面积时显示「未成圈 · N 次」，不显示 0 m² | 是（contract/two-three） |
| EXP-EMPTY-01 | 空态第二行说明 | EmptyState 支持 hint；榜单、通知、失地空态补一行「这里会有什么」 | 是（contract/two-three） |
| EXP-MINE-08 | 我的页入口分组 | 三组标签「我的记录 / 消息与设置 / 账号」，入口行高 56，不再 72 一行 | 是（contract/two-three） |
| EXP-MINE-09 | 三层仪表盘口径 | 得/失标注为累计，另给「当前」持有面积，三个数各有出处 | 是（contract/two-three） |
| EXP-SEASON-03 | 赛季奖励差额 | 未达成的奖励显示「还差 N 分」，不用「未解锁」 | 是（contract/two-three） |
| EXP-LEAD-03 | 榜单筛选层级 | 城市/全国是弱化的二级筛选（抬升面 + 墨色），并注明排序口径 | 是（contract/two-three） |
| EXP-SET-02 | 外观卡移除 | 主题卡与预览卡整段删除，只留「恢复默认显示」 | 是（contract/two-three） |
| EXP-REC-15 | 未闭合后的下一步 | 记录详情给「去地图再跑一圈」，一步回到地图页 | 是（contract/two-three） |
| EXP-REC-16 | 已圈地筛选的规模 | 切到「已圈地」时组头显示「N 块 · 面积合计」，不再只给条数与距离 | 是（contract/two-three） |
| EXP-THEME-04 | 页面底色 | 我的/记录/赛季/印章护照的页面根统一用 canvas，卡片在底色上抬起 | 是（contract/two-three） |

## 13.4 2.3 运动中跟随与离线

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-TRACK-06 | 运动中地图跟随 | 运动中镜头跟着最新定位走（小步直接搬、大跳才动画）；手势拖动暂停跟随并出现「回到位置」；自己推镜头不会被误判成拖动 | 是（contract/two-three） |
| EXP-MAP-19 | 地图页跟随进行中的记录 | 收起到地图页后，镜头同样跟着 Tracker 的最新点走，不再停在开始处 | 是（contract/two-three） |
| EXP-OFFLINE-02 | 没网也能开始跑步 | 开始流程不等服务端建会话，先记录；会话 id 迟到只认当前这场，结算时再补建 | 是（contract/two-three） |
| EXP-OFFLINE-03 | 离线可见 | 运动页与地图页显示离线说明；网络恢复/断开即时更新；冷启动断网也能判断出来 | 是（contract/two-three） |
| EXP-OFFLINE-04 | 断网冷启动 | token 与上次的用户快照都在时，直接进主界面（不弹登录页）；服务端 401 才清快照并回登录页 | 是（contract/two-three） |

## 13.5 圈地规则（可查）

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-RULE-01 | 规则数字口径 | 收口距离、最短周长、最小面积、整块划转 95%、合并 3 m、最短时长、赛季门槛与夺回天数全部取自 `SportConfig`/`TrackPolicy`/`SeasonRules`，页面里没有写死的数字 | 是（contract/two-three） |
| EXP-RULE-02 | 规则入口 | 我的页「圈地规则」、记录详情「看规则」、结算未成圈「看规则」三处都能到规则页 | 是（contract/two-three） |
| EXP-RULE-03 | 规则页路由 | `Nav.RULES` 常量、`Index.ets` 引入与 destination 都齐 | 是（contract/two-three） |
| EXP-RULE-04 | 赛季口径一致 | 客户端 `SeasonRules` 与服务端 `season.js` 的 50 m² 门槛、10 基础分、2000 m² 步长、30/45 上限、15 分/块逐项一致 | 是（contract/two-three） |
| EXP-SET-03 | 位置点不够（少于两个） | 结算页说「这次没有记录到位置」并说明定位没开或一直原地会导致拿不到点，不再说「轨迹没有通过校验」也不误报「时间太短」 | 是（contract/two-three） |

## 13.6 战报卡两套风格

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-BATTLE-02 | 战报卡风格切换 | 「卡片风格」上有「战报」与「测绘图版」两枚胶囊，默认战报；切换后按所选风格渲染 360×480 卡片，导出仍是 3 倍 1080×1440 | 是（contract/two-three） |
| EXP-BATTLE-04 | 保存到相册 | 保存走系统对话框；系统只建空资源，代码把卡片内容写进目标并告知「图库「照片」里能看到」；用户取消不报成功 | 是（contract/two-three） |
| EXP-BATTLE-05 | 圈内地图 | 圈内地图默认关；开了才把地图页拍到的干净底图按领地轮廓裁进卡片；轮廓出屏或没拍到就退回剪影；拍图期间藏掉自家图层 | 是（contract/two-three） |
| EXP-BATTLE-06 | 圈内地图桥契约 | `getMap` 返回截图 dataUrl + 0..1 归一化轮廓 points + 截图真实像素 width/height；截图等 `cameraIdle`，轮廓出屏最多重试 3 次，不再固定 800ms；加载数与绘制日志可查 | 是（contract/two-three） |
| EXP-BATTLE-03 | 卡片数字来源 | 面积取领地 `areaM2`、周长由几何按球面近似算、期号由领地 id 派生、图例取运动名；页面里没有写死的示例数字 | 是（contract/two-three） |

## 13.7 2.4 印章护照排版

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-PASSPORT-01 | 印章格文字居中 | 十六枚印章的圆章与名字、已获得/未解锁三行在同一列里居中；名字过长按格宽省略，不会顶到隔壁格 | 是（contract/two-four） |
| EXP-PASSPORT-02 | 印章网格间距与配色 | 四列等宽，行距大于列距；圆章、文字颜色取当前主题 token，深浅色都跟着走 | 是（contract/two-four） |
| EXP-WORKOUT-07 | 运动中指标居中 | 计时、距离、配速与「预计圈住」四处文字各自在栏内居中，不贴在左边缘 | 是（contract/two-four） |
| EXP-REC-17 | 记录详情分享入口（安卓） | 只有 result=granted 且带领地 id 的记录，右上角才出现分享按钮；点击进入该地块的战报卡 | 是（contract/two-four-share） |
| EXP-REC-18 | 记录详情分享入口（鸿蒙） | 同上：canShare 只认 granted + territoryId，点击把 id 传给战报页 | 是（contract/two-four-share） |
| EXP-MINE-10 | 面积单位统一 | 安卓面积只出现 m² 与 km²，不再出现「公顷」；我的页数值与单位拆行显示 | 是（contract/two-four-share） |

## 13.8 2.5 统计口径与编年史（用户反馈）

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-STATS-01 | 两端面积规则一致 | 鸿蒙与安卓都先四舍五入到整平方米（不截断），小于 10,000 m² 输出带千分位的 m²，否则两位小数 km²；两端都不再出现「公顷」 | 是（contract/two-five-stats） |
| EXP-STATS-02 | 两端距离规则一致 | 不足 1 km 取整米，否则一律两位小数公里；安卓不再有 10 km 以上保留一位的单独分支 | 是（contract/two-five-stats） |
| EXP-STATS-03 | 版本号不再冒充收口次数 | 领地卡与编年史标题显示「第 N 版」；收口次数只取服务端 `closedCount` | 是（contract/two-five-stats） |
| EXP-STATS-04 | 我的页总里程同源同格式 | 两端都按层求和服务端 `distanceM`，再用同一个格式化器（≥1 km 两位小数），不再各自 `toFixed` / 取整 | 是（contract/two-five-stats） |
| EXP-CHRON-01 | 编年史补昵称 | 服务端读取时按 `userId` 回填 `nickname` / `fromNickname` / `toNickname`，首次落印事件写入创建者 `userId`，老数据也能显示「谁」 | 是（contract/two-five-stats、experience/naming） |
| EXP-CHRON-02 | 编年史渲染「谁」 | 鸿蒙编年史页、领地名片与安卓编年史都显示创建者、划转前后主人、改名/换徽记的人 | 是（contract/two-five-stats） |
| EXP-CHRON-03 | 编年史昵称缺失不闪退 | 旧数据/旧缓存没有 `nickname` / `fromNickname` / `toNickname` 字段时，鸿蒙领地名片与编年史页按空串兜底、退回「前主人 / 新主人」等中性文案，不再裸读 `.length` 崩溃 | 是（contract/two-five-stats） |

## 14. 源码契约与无障碍

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| EXP-PRIV-01 | 权限声明 | 五项权限齐全；定位理由文案存在；后台定位声明 | 是（contract/source） |
| EXP-PRIV-02 | 隐私说明 | 五条正文与 UX 5.12 逐字一致 | 是 |
| EXP-A11Y-01 | 图标按钮旁白 | 通知/定位/开始/继续/收起/回到位置/关闭/放弃 | 是 |
| EXP-A11Y-02 | 点击目标 | 不小于 44×44；主按钮 52 高 26 圆角 | 是 |
| EXP-A11Y-03 | 大字号 | 信息板可增高；摘要卡不写死高度 | 是 |
| EXP-A11Y-04 | 系统字号 | 声明 followSystem，最大 2 倍 | 是（contract/source） |
| EXP-A11Y-05 | 字号自适应 | 200% 下页头/行/弹层可增高且不透明 | 是（contract/source） |
| EXP-NAV-01 | 页面注册 | 所有 Nav 目标都注册且文件存在 | 是 |
| EXP-NAV-02 | 全屏页面 | 运动中/结算压栈，底部只有三 Tab | 是 |
| EXP-STYLE-01 | 文案集中 | UX 文案只在 Copy.ets，页面不复制 | 是 |
| EXP-STYLE-02 | 语气 | 页面文案无感叹号；Copy 不写“失败” | 是 |
| MAN-10 | 深色模式 | 所有页面背景 #121614、文字反色、层色不变 | 人工 |
| MAN-11 | 大字号/横屏 | 不裁切、不重排导航 | 人工 |
| MAN-12 | 对比度 | 正文 ≥7:1；层色按钮白字 ≥4.5:1；步行黄用墨色字 | 人工 |
| MAN-15 | 无障碍朗读 | 旁白顺序合理，图标按钮可读 | 人工 |
| MAN-22 | 12 项手感真机走查 | 三主题 × 明暗逐项通过；减少动效有替代 | 人工 |
| MAN-23 | 主题切换与降级 | 切换无白闪、保留滚动/弹层；低端机磨砂降级不换主题 | 人工 |
| MAN-24 | 2.2 设计系统走查 | 页头/列表行/按钮使用 2.2 字阶与最小高度；无文字符号导航；72 张基线通过 | 人工 |
| MAN-25 | 2.2 地图/字号/动效 | 暗色地图可读；200% 八条主路径不裁字；减少动效无位移残留 | 人工 |
| MAN-26 | 2.2 性能/夹具 | 冷启动 ≤1.0s、PSS ≤220MB；四类夹具不写账本、返回不残留 | 人工 |
| MAN-27 | 2.2 六页状态 | 按 `STATES-2.2.md` 核对空/错/载；记录读取失败可重试，不伪装成空记录 | 人工 + contract |
| MAN-28 | 2.3 规则页 | 三处入口可达；三类运动门槛 + 赛季/夺回/离线四段齐全；数字与结算一致；深浅色可读 | 人工 + contract |
| MAN-29 | 我的反馈行下钻箭头 | 360/390 宽与 200% 字号：时间是数据，不设行数上限、任何倍率都不截断（200% 折两行，更高倍率继续折、行高跟着长）；「查看详情」必须完整，出现「查看…」省略即判不通过；箭头 16vp 不被裁不被压、右缘贴卡片 14vp、与文字 ≥8vp、纵向居中；点箭头/文字/卡片各只进一次详情，点卡片外无反应。不通过时把时间与「查看详情+箭头」拆上下两行，只动这一行 | 人工 |
| MAN-30 | 战报首帧/缓存 | 冷访 300ms 内不出骨架；>300ms 显示「正在读取底图…」且开关灰；有缓存 <0.5s ready；全程不得出现「开关亮但圈内空」的帧 | 人工（环境阻断，待干净定位环境补测） |
| MAN-31 | 战报失败态重试 | 瓦片不可达 8s 后「这块地暂时取不到底图」+重试；重试只重发 `getMap`（data-calls 1/1→1/2），`getBattle` 仍 1 次、不整页 reload | 人工（环境阻断） |
| MAN-32 | 战报空态置灰 | 无轮廓或共线轮廓：开关灰、点击无反应、圈内不画并提示；有 url 但缺 geometry 同样置灰 | 人工（环境阻断） |
| MAN-33 | 连点两次保存 | 两次各存一张、时间戳不同、内容不串图（第二次不得存出第一次的图） | 人工（环境阻断） |
| MAN-34 | 风格与导出 | 切「蓝图」→等渲染→保存，导出图为蓝图冷色而非信号荧光绿；`battle_view` 的 `style` 与实际一致 | 人工（环境阻断） |

## 15. 真机自动化冒烟

| ID | 场景 / 操作 | 预期 | 自动化 |
| --- | --- | --- | --- |
| DEV-01 | 未登录冷启动 | 登录页出现“使用华为账号登录”与登录说明 | 是（device/ui-smoke） |
| DEV-02 | 已登录冷启动 | 地图页出现标题、三个 Tab、“跑步领地/绕完一圈后出现在这里”、通知/定位旁白，以及 2.0 图例（我的/他人/待确认）与比例尺 | 是 |
| DEV-03 | 启动稳定性 | App 进程存活，布局 dump 有可读文本 | 是 |
| DEV-04 | 真机「我的」页 | 点击底部“我的”，出现“问题与建议”入口 | 是 |
| DEV-05 | 真机反馈页 | 点击“问题与建议”，反馈页可打开，含提交、我的反馈、日志开关 | 是 |

## 16. 需要人工确认的体验项

以下项目依赖系统权限、真机传感器、系统通知、相机/地图渲染或主观视觉判断，
列入 [RELEASE-CHECKLIST.md](./RELEASE-CHECKLIST.md)，每次发布前在真机确认：

MAN-01、MAN-02、MAN-03、MAN-04、MAN-05、MAN-06、MAN-07、MAN-08、MAN-09、MAN-10、
MAN-11、MAN-12、MAN-13、MAN-14、MAN-15、MAN-16、MAN-17、MAN-18、MAN-19、MAN-20、MAN-21、
MAN-22、MAN-23、MAN-24、MAN-25、MAN-26、MAN-27、MAN-28。

## 17. 明确不在自动化范围

- 华为账号真实登录（需要 AGC + 真机账号）。
- 系统定位/后台定位授权弹窗与锁屏后台采集。
- 华为地图底图与权限（依赖 AGC Map Kit）。
- 视觉像素级对比（颜色、间距由 token 与人工清单覆盖）。
- 多设备并发与真实弱网时延（单进程服务端，v1 取舍见 `deploy/README.md`）。

## 18. 变更流程

1. **体验改动**（页面结构、交互、文案、视觉、阈值提示）：
   先改本文件的预期，再改 `client-logic` / `experience` / `contract` 对应用例；
   新增体验点必须新增用例 ID，禁止只改实现。
2. **纯问题修复**：必须新增一条回归用例（新 ID 或扩充原用例断言），
   并保证全量门禁绿色；不允许跳过失败用例上线。
3. **发布 / 部署**：
   - `node test/run-all.mjs --gate` 全绿；
   - 有设备时 `node test/run-all.mjs --gate --device` 全绿；
   - 按 [RELEASE-CHECKLIST.md](./RELEASE-CHECKLIST.md) 完成真机人工项；
   - `deploy/start.ps1` / `deploy/prod/deploy.ps1` 内置门禁，失败会中止。
4. **禁止用删用例的方式让门禁变绿**：`check-cases.mjs` 要求自动化用例不少于
   140 条，并校验用例 ID 与发布清单一一对应。
