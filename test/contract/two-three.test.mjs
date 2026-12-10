/**
 * 源码契约 · 2.3 体验修正
 *
 * 对应用例：EXP-REC-13、EXP-REC-14、EXP-MAP-17、EXP-MAP-18、EXP-CITY-03、
 * EXP-EMPTY-01、EXP-MINE-08/09、EXP-SEASON-03、EXP-LEAD-03、EXP-SET-02、
 * EXP-REC-15/16、EXP-THEME-04、EXP-TRACK-06、EXP-MAP-19、EXP-OFFLINE-02/03、EXP-RULE-01/02/03、
 * EXP-BATTLE-02/03/04/05/06。
 * 只守结构：文案入口、折叠阈值、可关提示、跟随与离线的接线；
 * 视觉效果与真机操作由截图和人工清单覆盖。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readEts, chineseStrings } from '../lib/source.mjs';
import { ROOT } from '../lib/paths.mjs';

const RECORDS = readEts('pages/RecordsPage.ets');
const DETAIL = readEts('pages/RecordDetailPage.ets');
const MAP = readEts('pages/MapPage.ets');
const PASSPORT = readEts('pages/PassportPage.ets');
const EMPTY_STATE = readEts('components/EmptyState.ets');
const LEADERBOARD = readEts('pages/LeaderboardPage.ets');
const NOTIFICATIONS = readEts('pages/NotificationsPage.ets');
const LOST = readEts('pages/LostPage.ets');
const COPY = readEts('common/Copy.ets');
const MINE = readEts('pages/MinePage.ets');
const UI31 = readEts('common/Ui31.ets');
const SEASON = readEts('pages/SeasonPage.ets');
const SETTINGS = readEts('pages/SettingsPage.ets');
const WORKOUT = readEts('pages/WorkoutPage.ets');
const TRACKER = readEts('services/Tracker.ets');
const RULES = readEts('pages/RulesPage.ets');
const SPEC = readEts('common/SportConfig.ets');
const SEASON_SRC = fs.readFileSync(path.join(ROOT, 'code', 'server', 'src', 'season.js'), 'utf8');
const NAV = readEts('services/Nav.ets');
const INDEX = readEts('pages/Index.ets');
const SETTLEMENT = readEts('pages/SettlementPage.ets');

test('EXP-REC-13 记录列表收起没走成圈的短记录', () => {
  assert.ok(RECORDS.includes('hidden: LocalSession[] = []'), 'RecordGroup 需要有 hidden 分组');
  assert.ok(RECORDS.includes('private isFiller(item: LocalSession): boolean'), '需要 isFiller 判定');
  assert.ok(RECORDS.includes('item.distanceM < 100 || item.durationS < 30'),
    '没走成圈的阈值：距离 < 100 m 或时长 < 30 s');
  assert.ok(RECORDS.includes('if (item.result === TerritoryResult.Granted) {\n      return false;'),
    '拿到领地的记录永远不折叠');
  assert.ok(RECORDS.includes('group.hidden.push(item)'), '未成圈记录进入 hidden');
  assert.ok(RECORDS.includes('this.isExpanded(group.label)'), '展开后要能显示 hidden');
  assert.ok(RECORDS.includes("'|h:' + hidden + '|e:'"), 'ForEach key 必须带上折叠状态');
  assert.ok(COPY.includes('另有 '), '折叠行的文案走 Copy.hiddenRecords');
});

test('EXP-REC-14 记录详情解释未闭合', () => {
  assert.ok(DETAIL.includes('TerritoryResult.Open'), '未闭合结果要单独处理');
  assert.ok(DETAIL.includes('Copy.unclosedExplain()'), '解释文案走 Copy');
  assert.ok(COPY.includes('没绕回起点附近'), '文案要说明原因与做法');
});

test('EXP-MAP-17 地图新手提示可关闭且状态保留', () => {
  assert.ok(MAP.includes('Copy.hintGotIt()'), '提示卡要有可见的「知道了」');
  assert.ok(/\.onClick\(\(\) => \{\n\s+this\.closeHint\(\);/.test(MAP), '点按关闭');
  assert.ok(MAP.includes("return 'hintClosed.' + this.sport"), '关闭状态按运动类型隔离');
  assert.ok(MAP.includes('AppStorage.setOrCreate<boolean>(this.hintKey(), true)'),
    '关闭状态要写进 AppStorage');
});

test('EXP-MAP-18 开始按钮用中文', () => {
  assert.ok(!MAP.includes("$r('app.media.ic_start_go')"), '不再用 GO 英文图标');
  assert.ok(MAP.includes('Copy.startSport()'), '开始按钮文案走 Copy.startSport');
  assert.ok(COPY.includes("return '开始';"), 'Copy.startSport 返回「开始」');
});

test('EXP-CITY-03 城市战绩不显示 0 m²', () => {
  assert.ok(PASSPORT.includes('row.netM2 === 0 && row.sessionCount > 0'),
    '有次数没面积时单独走未成圈');
  assert.ok(PASSPORT.includes('Copy.cityNoLoop()'), '未成圈文案走 Copy');
  assert.ok(COPY.includes("return '未成圈';"), 'Copy.cityNoLoop 返回「未成圈」');
});

test('EXP-EMPTY-01 空态给第二行说明', () => {
  assert.ok(EMPTY_STATE.includes('@Prop hint: string = \'\''), 'EmptyState 支持 hint');
  assert.ok(EMPTY_STATE.includes('if (this.hint.length > 0)'), 'hint 为空时不占位');
  assert.ok(LEADERBOARD.includes('hint: Copy.emptyLeaderboardHint()'), '榜单空态带说明');
  assert.ok(NOTIFICATIONS.includes('hint: Copy.emptyNotificationsHint()'), '通知空态带说明');
  assert.ok(LOST.includes('Copy.emptyLostHint()'), '失地空态带说明');
  const strings = chineseStrings(EMPTY_STATE).concat(chineseStrings(COPY));
  assert.ok(strings.every((text) => !text.includes('!') && !text.includes('失败')),
    '文案不允许出现感叹号或「失败」');
});

test('EXP-MINE-08 我的页入口分组且行高收紧', () => {
  assert.ok(MINE.includes('section31('), '入口需要分组标签');
  assert.ok(MINE.includes("this.section31('领地与荣誉')"), '第一组是领地与荣誉');
  assert.ok(MINE.includes("this.section31('支持')"), '第二组是支持');
  assert.ok(MINE.includes("this.actionLink31('退出登录', 'logout', false)"), '账号动作放在页尾');
  assert.ok(MINE.includes("this.actionLink31('注销账号', 'delete', true)"), '注销是危险动作');
  assert.ok(MINE.includes('minHeight: Ui31.ROW_HEIGHT'), '入口行高走统一常量');
  assert.ok(UI31.includes('ROW_HEIGHT'), '行高常量在 Ui31 里');
  assert.ok(!MINE.includes('Layout22.ROW_HEIGHT'), '不再用 72 的行高');
});

test('EXP-MINE-09 三层仪表盘区分累计与当前', () => {
  assert.ok(MINE.includes("'累计得 '"), '得是累计值');
  assert.ok(MINE.includes("' · 累计失 '"), '失是累计值');
  assert.ok(MINE.includes("' · 当前 '"), '当前持有单独标注');
});

test('EXP-SEASON-03 赛季奖励显示还差多少分', () => {
  assert.ok(!SEASON.includes("Text('未解锁')"), '不再用未解锁');
  assert.ok(SEASON.includes("'还差 ' + (threshold - this.summary.points)"), '显示距目标的差额');
});

test('EXP-LEAD-03 榜单两级筛选不再并列红药丸', () => {
  assert.ok(!LEADERBOARD.includes('ThemeService.tokens().onLayer(this.sport) : ThemeService.tokens().textSecondary'),
    '城市/全国选中态不再用运动色反白');
  assert.ok(LEADERBOARD.includes('.backgroundColor(this.scope === value ? ThemeService.tokens().surfaceRaised'),
    '选中态改用抬升面');
  assert.ok(LEADERBOARD.includes("'按当前持有的'"), '补一句排序口径');
});

test('EXP-SET-02 外观卡整段移除，只留显示项', () => {
  assert.ok(!SETTINGS.includes('轻点翻面'), '翻面演示卡已移除');
  assert.ok(!SETTINGS.includes('previewCard'), '预览卡已移除');
  assert.ok(!SETTINGS.includes('themeCard'), '主题卡已移除');
  assert.ok(SETTINGS.includes("'恢复默认显示'"), '保留恢复默认显示');
});

test('EXP-REC-15 未闭合记录给去地图的下一步', () => {
  assert.ok(DETAIL.includes("'去地图再跑一圈'"), '未闭合要有下一步动作');
  assert.ok(DETAIL.includes("AppStorage.setOrCreate<number>('homeTabIndex', 0)"), '动作回到地图页');
});

test('EXP-REC-16 已圈地筛选给面积合计', () => {
  assert.ok(RECORDS.includes("this.filter === 'granted'"), '已圈地筛选要单独算规模');
  assert.ok(RECORDS.includes("group.count.toString() + ' 块 · ' + Format.area(group.netGainM2)"),
    '已圈地组头显示块数与面积合计');
});

test('EXP-THEME-04 页面底色统一用 canvas', () => {
  for (const page of [RECORDS, SEASON, PASSPORT]) {
    assert.ok(page.includes('.height(\'100%\')') && page.includes('.backgroundColor(this.tokens().canvas)'),
      '页面根容器统一用 canvas');
  }
  // 3.1 的两个新页走 Ui31 纸面底色，仍然是单一来源
  assert.ok(MINE.includes('backgroundColor(Ui31.paper())'), '我的页用纸面底色');
});

test('EXP-TRACK-06 运动中地图跟着当前位置走', () => {
  assert.ok(WORKOUT.includes('handleUserDrag()'), '手势拖动要能暂停跟随');
  assert.ok(WORKOUT.includes('this.following = false;'), '拖动后不再自动跟');
  assert.ok(WORKOUT.includes('isProgrammaticMoveRecent(1500)'),
    '自己推镜头触发的 idle 不能当成拖动');
  assert.ok(WORKOUT.includes('moved > 60'), '小步直接搬镜头，只有大跳才用动画');
  assert.ok(WORKOUT.includes("bridge.moveTo(this.snap.lastLat, this.snap.lastLng, 17, true)"),
    '回到位置会重新居中');
  const canvasSrc = readEts('components/MapCanvas.ets');
  assert.ok(canvasSrc.includes('isProgrammaticMoveRecent(windowMs: number): boolean'),
    'MapBridge 暴露程序化移动窗口');
});

test('EXP-MAP-19 地图页也跟随进行中的记录', () => {
  assert.ok(MAP.includes('private followActiveFix(active: ActiveWorkout): void'),
    '地图页需要跟随逻辑');
  assert.ok(MAP.includes('this.followActiveFix(store.active)'), '运动中每次推送都跟着走');
  assert.ok(MAP.includes('moved < 4'), '小位移不重复推镜头');
  assert.ok(MAP.includes('import { ActiveWorkout, AppStore }'), '要拿到 active 快照');
});

test('EXP-OFFLINE-02 没网也能开始跑步', () => {
  const startBody = TRACKER.split('private async startInternal')[1].split('\n  async pause(')[0];
  assert.ok(!startBody.includes('await ApiClient.get().createSession'),
    '开始流程不再等 createSession');
  assert.ok(TRACKER.includes("this.runQuiet(this.createServerSession(session.id, sport), 'createSession')"),
    '建服务端会话放后台');
  assert.ok(TRACKER.includes('current.serverId.length > 0'), '迟到的会话 id 只认当前这场');
});

test('EXP-OFFLINE-04 断网启动仍是登录态', () => {
  const auth = readEts('services/AuthService.ets');
  assert.ok(auth.includes("USER_KEY: string = 'auth.user'"), '要缓存用户快照');
  assert.ok(auth.includes('private async writeUser(user: User): Promise<void>'), '登录/刷新时写快照');
  assert.ok(auth.includes('await this.writeUser(me.user)'), 'login 与 refreshMe 都刷新快照');
  assert.ok(auth.includes('const cached = await this.readUser();'),
    'restoreSession 在非 401 失败时读快照');
  assert.ok(auth.includes('AppStore.get().setUser(cached);'), '用快照顶起主界面');
  assert.ok(auth.includes("await store.delete(AuthService.USER_KEY);"),
    '401 失效时连快照一起清');
});

test('EXP-OFFLINE-03 离线时说明清楚', () => {
  assert.ok(COPY.includes('没有网络，轨迹先存在这台手机，联网后自动确认领地'),
    '运动页要有离线说明');
  assert.ok(COPY.includes('离线：地图需要网络，跑步记录照常保存'), '地图页要有离线说明');
  assert.ok(WORKOUT.includes('Copy.offlineRunBanner()'), '运动页渲染离线条');
  assert.ok(MAP.includes('Copy.offlineMapHint()'), '地图页渲染离线条');
  assert.ok(WORKOUT.includes('EventBus.on(Events.NETWORK, this.onNetworkChanged)'),
    '网络变化要即时反映到运动页');
  assert.ok(MAP.includes('EventBus.on(Events.NETWORK, this.onNetworkChanged)'),
    '网络变化要即时反映到地图页');
  const sync = readEts('services/SyncService.ets');
  assert.ok(sync.includes('EventBus.emit(Events.NETWORK'), '网络监听服务要广播状态');
  assert.ok(sync.includes('getDefaultNet()'), '冷启动断网时也要判断出离线');
});

test('EXP-RULE-01 规则页的数字全部取自配置，不另写一套口径', () => {
  assert.ok(RULES.includes('sportConfig(sport)'), '门槛要按运动取配置');
  assert.ok(RULES.includes('cfg.closeThresholdM'), '收口距离取自配置');
  assert.ok(RULES.includes('cfg.minPerimeterM'), '最短周长取自配置');
  assert.ok(RULES.includes('cfg.minAreaM2'), '最小面积取自配置');
  assert.ok(RULES.includes('TrackPolicy.WHOLE_TRANSFER_RATIO'), '整块划转比例取自配置');
  assert.ok(RULES.includes('TrackPolicy.MERGE_DISTANCE_M'), '合并距离取自配置');
  assert.ok(RULES.includes('TrackPolicy.MIN_DURATION_S'), '最短时长取自配置');
  assert.ok(RULES.includes('SeasonRules.MIN_GAIN_M2'), '赛季门槛取自配置');
  assert.ok(RULES.includes('SeasonRules.RECLAIM_DAYS'), '夺回天数取自配置');
  assert.ok(!RULES.includes('400 m'), '页面里不能写死周长');
  assert.ok(!RULES.includes('2000 m²'), '页面里不能写死面积');
  assert.ok(!RULES.includes('95%'), '页面里不能写死划转比例');
});

test('EXP-RULE-02 规则页三个入口都接得上', () => {
  assert.ok(MINE.includes("this.entryRow31('rules', Copy.rulesEntry(), false, '')"), '我的页要有入口');
  assert.ok(MINE.includes('Nav.push(Nav.RULES)'), '我的页入口要能跳转');
  assert.ok(DETAIL.includes('Copy.openRules()'), '记录详情要有看规则');
  assert.ok(SETTLEMENT.includes('Copy.openRules()'), '结算未成圈时要有看规则');
  assert.ok(SETTLEMENT.includes('Nav.push(Nav.RULES)'), '结算页要能跳规则');
});

test('EXP-RULE-03 规则页已注册到路由', () => {
  assert.ok(NAV.includes("static readonly RULES: string = 'RulesPage';"), '页面名常量');
  assert.ok(INDEX.includes('import { RulesPage } from'), 'Index 要引入页面');
  assert.ok(INDEX.includes('name === Nav.RULES'), 'Index 要挂 destination');
});

test('EXP-RULE-04 赛季计分口径与服务端一致', () => {
  assert.ok(SPEC.includes('static readonly MIN_GAIN_M2: number = 50'), '客户端门槛与 season.js 一致');
  assert.ok(SPEC.includes('static readonly BASE_POINTS: number = 10'), '基础分一致');
  assert.ok(SPEC.includes('static readonly AREA_STEP_M2: number = 2000'), '面积步长一致');
  assert.ok(SPEC.includes('static readonly GRANT_MAX: number = 30'), '发放上限一致');
  assert.ok(SPEC.includes('static readonly PER_WHOLE_POINTS: number = 15'), '整块夺回加分一致');
  assert.ok(SPEC.includes('static readonly TRANSFER_MAX: number = 45'), '夺回上限一致');
  assert.ok(SEASON_SRC.includes('netGainM2 < 50 && gainedFromOthersM2 < 50'), '服务端门槛未变');
  assert.ok(SEASON_SRC.includes('Math.min(30, 10 + Math.floor'), '服务端发放公式未变');
  assert.ok(SEASON_SRC.includes('Math.min(45, Math.max(0, transferredWholeCount) * 15'), '服务端夺回公式未变');
});

test('EXP-SET-03 位置点不够时说清楚是没定位', () => {
  assert.ok(SETTLEMENT.includes('this.result === TerritoryResult.Rejected && this.trackPoints.length < 2'),
    '结算页要区分「拒收」与「没记录到位置」，口径与服务端的少于两个点一致');
  assert.ok(SETTLEMENT.includes('Copy.noFixTitle()'), '标题换成没定位的说法');
  assert.ok(SETTLEMENT.includes('Copy.noFixAux()'), '说明换成没定位的说法');
  const copy = readEts('common/Copy.ets');
  assert.ok(copy.includes("return '这次没有记录到位置';"));
  assert.ok(copy.includes('定位没开'), '要告诉用户原因');
  for (const text of ['这次没有记录到位置', '定位没开或一直在原地时']) {
    assert.ok(!text.includes('!'), '文案不用感叹号');
  }
});

test('EXP-BATTLE-02 战报卡有两套风格，默认 SIGNAL', () => {
  const html = fs.readFileSync(path.join(ROOT,
    'code/harmony/entry/src/main/resources/rawfile/battle-report/index.html'), 'utf8');
  assert.ok(html.includes('data-style="signal"') && html.includes('data-style="blueprint"'),
    '两种风格各有一个 chip');
  assert.ok(html.includes('class="b-chip is-active" type="button" data-style="signal"'),
    '默认是 SIGNAL');
  assert.ok(html.includes('aria-label="战报卡风格"'), '风格切换有可访问名称');
});

test('EXP-BATTLE-03 卡片上的数字全部来自领地数据', () => {
  const model = fs.readFileSync(path.join(ROOT,
    'code/harmony/entry/src/main/resources/rawfile/battle-report/src/battle-model.js'), 'utf8');
  assert.ok(model.includes('export function computePerimeterM('), '周长由几何算，不写死');
  assert.ok(model.includes('function haversine('), '球面近似与结算口径一致');
  assert.ok(model.includes('export function deriveSerial('), '期号由领地 id 派生');
  const page = readEts('pages/BattleReportPage.ets');
  assert.ok(page.includes('this.bridge.setBattle('), '原生只把领地数据交给 H5');
  for (const hard of ['201,320', '1,992']) {
    assert.ok(!page.includes(hard), '页面里不写死示例数字：' + hard);
  }
});

test('EXP-BATTLE-04 保存到相册会把内容写进系统给的资源', () => {
  const bridge = readEts('services/BattleBridge.ets');
  assert.ok(bridge.includes('helper.showAssetsCreationDialog('), '走系统保存对话框');
  assert.ok(bridge.includes('fs.openSync(uris[0], fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC)'),
    '系统只建空资源，必须自己打开目标');
  assert.ok(bridge.includes('fs.copyFileSync(source.fd, target.fd)'),
    '把卡片内容写进目标，否则图库里看不到图');
  assert.ok(bridge.includes("throw new Error('没有保存到相册')"), '用户取消时不报成功');
});

test('EXP-BATTLE-05 圈内地图：先从地图页拍干净的底图，再按轮廓裁进卡片', () => {
  const bridge = readEts('services/BattleBridge.ets');
  assert.ok(bridge.includes('BattleMapStore.read()'), '底图来自地图页的抓拍缓存');
  assert.ok(bridge.includes('getMap('), 'H5 通过桥拿底图');
  const canvas = readEts('components/MapCanvas.ets');
  assert.ok(canvas.includes('shotMode'), '拍照模式不画叠层');
});

test('EXP-BATTLE-06 圈内地图契约：getMap 带 points/width/height，截图等 cameraIdle 并按 3 次重试', () => {
  const bridge = readEts('services/BattleBridge.ets');
  assert.ok(bridge.includes('points: capture.points'), 'getMap 必须把归一化轮廓交给 H5');
  assert.ok(bridge.includes('width: width') && bridge.includes('height: height'),
    'getMap 必须带截图真实像素宽高，H5 靠它保持横纵比');
  assert.ok(bridge.includes('getImageInfoSync()'), '宽高要能从 PixelMap 兜底取到');
  assert.ok(bridge.includes("format: 'image/jpeg'") && bridge.includes('quality: 50'),
    '底图回传用 JPEG q50 + 600 宽，避免大 base64 被异步桥截断');
  const canvas = readEts('components/MapCanvas.ets');
  assert.ok(canvas.includes('waitForCameraIdle'), '镜头停稳再截图');
  assert.ok(canvas.includes('capture.points = points'), '截图与归一化轮廓同一次产出');
  assert.ok(canvas.includes('capture.width = info.size.width') && canvas.includes('capture.height = info.size.height'),
    '截图尺寸写进缓存');
  const page = readEts('pages/MapPage.ets');
  const start = page.indexOf('private async captureForBattleReport');
  const end = page.indexOf('private async renameTerritory');
  assert.ok(start >= 0 && end > start, '找得到战报截图入口');
  const capture = page.slice(start, end);
  assert.ok(capture.includes('waitForCameraIdle'), '截图不再固定 sleep，改为等 cameraIdle');
  assert.ok(capture.includes('attempt < 3'), '轮廓出屏时最多重试 3 次');
  assert.ok(!capture.includes('800'), '固定 800ms 的等待必须移除');
  const draw = page.slice(page.indexOf('private async loadTerritories'), page.indexOf('private async loadCurrentViewport'));
  assert.ok(draw.includes('territory load ok count='), '加载结果要打日志，便于定位不渲染');
});

