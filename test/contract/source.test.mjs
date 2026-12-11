/**
 * 源码契约 · 权限、隐私、无障碍、导航、发布配置与关键接线
 *
 * 对应用例：EXP-PRIV-01~03、EXP-A11Y-01~05、EXP-NAV-01~02、
 * EXP-STYLE-01~02、EXP-REL-04、EXP-TRACK-01~04、EXP-OFFLINE-01、
 * EXP-NOTI-07、EXP-MAP-11、EXP-REC-08、EXP-AUTH-09。
 *
 * 这里检查的是“产品结构不允许被无意改掉”的约束；行为正确性由
 * client-logic / experience 用例保证。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  chineseStrings,
  listEtsFiles,
  readEts,
  readHarmony,
  readJsonResource
} from '../lib/source.mjs';
import { RESOURCES_DIR } from '../lib/paths.mjs';

test('EXP-PRIV-01 权限声明齐全，定位理由文案存在且声明后台定位', () => {
  const moduleJson = readEts('../module.json5').replace(/\/\/.*$/gm, '');
  for (const permission of [
    'ohos.permission.INTERNET',
    'ohos.permission.APPROXIMATELY_LOCATION',
    'ohos.permission.LOCATION',
    'ohos.permission.LOCATION_IN_BACKGROUND',
    'ohos.permission.KEEP_BACKGROUND_RUNNING'
  ]) {
    assert.ok(moduleJson.includes(permission), `缺少权限 ${permission}`);
  }
  assert.ok(moduleJson.includes('"backgroundModes"'));
  assert.ok(moduleJson.includes('"location"'));

  const strings = readJsonResource(path.join('base', 'element', 'string.json'));
  const names = strings.string.map((item) => item.name);
  for (const name of ['reason_location', 'reason_approximately_location', 'reason_location_background']) {
    assert.ok(names.includes(name), `缺少权限理由 ${name}`);
  }
  assert.ok(moduleJson.includes('$string:reason_location'));
  assert.ok(moduleJson.includes('$string:reason_location_background'));
});

test('EXP-PRIV-02 隐私说明五条与 UX 5.12 一致', () => {
  const page = readEts('pages/PrivacyPage.ets');
  const expected = [
    '定位用来记录轨迹、判断有没有闭合、把你放回地图中心。',
    '后台定位只在一次运动进行中使用。结束后停止连续任务。',
    '别人能看到你已经结算的领地，看不到你正在走的轨迹，也看不到轨迹点。',
    '你可以删除运动记录。删除不会改地图上已经结算的领地。',
    '你可以放弃领地或注销账号。放弃和注销都会把范围变成无主。'
  ];
  for (const line of expected) {
    assert.ok(page.includes(line), `隐私说明缺少：${line}`);
  }
  assert.equal((page.match(/new PrivacySection\(/g) ?? []).length, 5);
});

test('EXP-PRIV-03 定位与后台说明在系统弹窗前出现，可取消或仅前台记录', () => {
  const page = readEts('pages/MapPage.ets');
  assert.ok(page.includes('Copy.permissionLocationTitle()'));
  assert.ok(page.includes('Copy.permissionLocationBody()'));
  assert.ok(page.includes("label: '继续'"));
  assert.ok(page.includes("Text('稍后')"));
  assert.ok(page.includes('Copy.permissionBackgroundTitle()'));
  assert.ok(page.includes('Copy.permissionBackgroundBody()'));
  assert.ok(page.includes("label: this.starting ? '正在开始…' : '允许并开始'"));
  assert.ok(page.includes("label: '仅在打开时记录'"));
  // 开始前先查前台权限；未授权先展示应用内说明。
  assert.ok(page.includes('private async checkBeforeStart()'));
  assert.ok(page.includes('this.showPermissionSheet = true;'));
});

test('EXP-TRACK-05 开始运动不静默失败：活跃/启动中报原因，残留会话清理', () => {
  const tracker = readEts('services/Tracker.ets');
  assert.ok(tracker.includes("new AppError('SESSION_ACTIVE', '还有一次运动没有结束')"));
  assert.ok(tracker.includes("new AppError('STARTING', '正在开始，请稍候')"));
  assert.ok(tracker.includes('stale tracker session without active store, clearing'));
  assert.ok(tracker.includes('this.clearRuntime();'));
});

test('EXP-A11Y-01 图标按钮与关键动作都有无障碍旁白', () => {
  const map = readEts('pages/MapPage.ets');
  const workout = readEts('pages/WorkoutPage.ets');
  const sheet = readEts('components/TerritorySheet.ets');

  for (const text of [
    "accessibilityText('通知')",
    "accessibilityText('定位')",
    "accessibilityText('定位到当前位置')",
    "accessibilityText(this.hasActive ? '继续' : Format.startLabel(this.sport))",
    "accessibilityText('打开运动中页面')"
  ]) {
    assert.ok(map.includes(text), `地图缺少旁白：${text}`);
  }
  assert.ok(workout.includes("accessibilityText('收起到地图')"));
  assert.ok(workout.includes("accessibilityText('回到位置')"));
  assert.ok(sheet.includes("accessibilityText('关闭领地名片')"));
  assert.ok(sheet.includes("accessibilityText('放弃这块领地')"));
});

test('EXP-A11Y-02 点击目标不小于 44×44，主按钮至少 52 高、28 圆角', () => {
  const map = readEts('pages/MapPage.ets');
  const workout = readEts('pages/WorkoutPage.ets');
  const sheet = readEts('components/TerritorySheet.ets');
  const button = readEts('components/PrimaryButton.ets');
  const theme = readEts('common/Theme.ets');

  assert.ok(map.includes('Metric.TOUCH_MIN'));
  assert.ok(map.includes('Metric.START_BUTTON'));
  assert.ok(workout.includes('Metric.TOUCH_MIN'));
  assert.ok(sheet.includes('Metric.TOUCH_MIN'));
  assert.ok(theme.includes('PRIMARY_BUTTON_HEIGHT: number = 52'));
  assert.ok(theme.includes('PRIMARY_BUTTON_RADIUS: number = 28'));
  assert.ok(button.includes('.constraintSize({ minHeight: this.tokens().buttonHeight })'));
  assert.ok(button.includes('.borderRadius(this.tokens().buttonRadius)'));
  assert.ok(button.includes('.width(\'100%\')'));
});

test('EXP-A11Y-03 信息板与摘要卡允许随字号增高，不固定高度裁切', () => {
  const map = readEts('pages/MapPage.ets');
  const workout = readEts('pages/WorkoutPage.ets');

  assert.ok(workout.includes('.constraintSize({ minHeight: Metric.INFO_PANEL_HEIGHT })'));
  // 摘要卡容器：layoutWeight(1) + padding，不写死高度。
  assert.ok(map.includes('.layoutWeight(1)\n    .alignItems(HorizontalAlign.Start)\n    .padding(Space.M)'));
  assert.ok(!map.includes('.height(Metric.INFO_PANEL_HEIGHT)'));
});

test('EXP-A11Y-04 应用声明跟随系统字号，最大 2 倍', () => {
  const app = readHarmony('AppScope/app.json5');
  const profile = JSON.parse(readHarmony('AppScope/resources/base/profile/configuration.json'));
  assert.ok(app.includes('"configuration": "$profile:configuration"'));
  assert.equal(profile.configuration.fontSizeScale, 'followSystem');
  assert.equal(profile.configuration.fontSizeMaxScale, '2');
});

test('EXP-A11Y-05 200% 字号下页头、行与弹层可增高且不透明', () => {
  const map = readEts('pages/MapPage.ets');
  const settings = readEts('pages/SettingsPage.ets');
  const records = readEts('pages/RecordsPage.ets');
  const mine = readEts('pages/MinePage.ets');
  const leader = readEts('pages/LeaderboardPage.ets');
  const settlement = readEts('pages/SettlementPage.ets');
  const switchFile = readEts('components/ElasticSwitch.ets');

  // 2.4 删掉主题选择，设置页只剩显示项；行与开关都随字号增高。
  assert.ok(!settings.includes('themeCard('));
  assert.ok(!settings.includes('previewCard('));
  assert.ok(settings.includes('.constraintSize({ minHeight: 52 })'));
  assert.ok(switchFile.includes('.height(44)'));
  assert.ok(switchFile.includes('.padding({ top: 9, bottom: 9 })'));
  // 地图弹层用不透明画布，避免 200% 大字号下透出底图。
  assert.ok(map.includes('.backgroundColor(this.tokens().canvas)'));
  // 关键页头与列表行用最小高度随字号增高。
  assert.ok(records.includes('.constraintSize({ minHeight: 52 })'));
  assert.ok(mine.includes('.constraintSize({ minHeight: 72 })'));
  assert.ok(leader.includes('.constraintSize({ minHeight: 56 })'));
  assert.ok(settlement.includes('.constraintSize({ minHeight: Metric.TOUCH_MIN })'));
});

test('EXP-NAV-01 所有 Nav 目标都注册了页面，导航常量与文件名一致', () => {
  const nav = readEts('services/Nav.ets');
  const index = readEts('pages/Index.ets');
  const mine = readEts('pages/MinePage.ets');
  const expected = [
    ['WORKOUT', 'WorkoutPage'],
    ['SETTLEMENT', 'SettlementPage'],
    ['RECORD_DETAIL', 'RecordDetailPage'],
    ['LEADERBOARD', 'LeaderboardPage'],
    ['NOTIFICATIONS', 'NotificationsPage'],
    ['PRIVACY', 'PrivacyPage'],
    ['DELETE_ACCOUNT', 'DeleteAccountPage']
  ];
  for (const [constant, page] of expected) {
    assert.ok(nav.includes(`static readonly ${constant}: string = '${page}'`), `Nav.${constant}`);
    assert.ok(index.includes(`name === Nav.${constant}`), `Index 未注册 ${page}`);
    assert.ok(index.includes(`import { ${page} }`), `Index 未导入 ${page}`);
    assert.ok(fs.existsSync(path.join(RESOURCES_DIR, '..', 'ets', 'pages', `${page}.ets`)), `缺少 ${page}.ets`);
  }
  // 记录页是首页的第二个 Tab，不是 NavDestination：压栈只会得到一个空白页。
  // 「我的」里的「运动记录」因此切 Tab，而不是 push。
  assert.ok(nav.includes("static readonly RECORDS: string = 'RecordsPage'"), 'Nav.RECORDS');
  assert.ok(mine.includes("AppStorage.setOrCreate<number>('homeTabIndex', 1)"),
    '我的页「运动记录」应切到记录 Tab');
  assert.ok(mine.includes('Nav.clearToRoot()'), '切 Tab 前先回到根页面');
  assert.ok(!index.includes('RecordsPage()'), 'RecordsPage 不能直接在 destinations 里渲染');
  assert.ok(!index.includes('Nav.MINE'));
});

test('EXP-NAV-02 运动中与结算全屏压栈，底部只有三个 Tab', () => {
  const home = readEts('pages/HomePage.ets');
  const workout = readEts('pages/WorkoutPage.ets');
  const settlement = readEts('pages/SettlementPage.ets');

  assert.equal((home.match(/\.tabBar\(this\.tabBuilder\(/g) ?? []).length, 3);
  for (const label of ['地图', '记录', '我的']) {
    assert.ok(home.includes(label), `底部导航缺少 ${label}`);
  }
  assert.ok(!home.includes('WorkoutPage'));
  assert.ok(!home.includes('SettlementPage'));
  assert.ok(workout.includes('NavDestination()'));
  assert.ok(settlement.includes('NavDestination()'));
});

test('EXP-STYLE-01 UX 文案集中放在 Copy.ets，页面不复制一份', () => {
  const copy = readEts('common/Copy.ets');
  const copyLines = chineseStrings(copy).filter((line) => line.length >= 8);
  assert.ok(copyLines.length >= 30, `Copy.ets 文案过少：${copyLines.length}`);

  const offenders = [];
  for (const file of listEtsFiles()) {
    if (file.endsWith('Copy.ets') || file.endsWith('Format.ets')) {
      continue;
    }
    const text = readEts(file);
    for (const line of copyLines) {
      if (text.includes(line)) {
        offenders.push(`${file} 复制了文案：${line}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('EXP-STYLE-02 语气规范：不用感叹号，不把未发放写成失败', () => {
  const copy = readEts('common/Copy.ets');
  assert.ok(!copy.includes('失败'), 'Copy.ets 不应出现“失败”');
  assert.ok(!copy.includes('!') && !copy.includes('！'), 'Copy.ets 不应出现感叹号');

  const offenders = [];
  for (const file of listEtsFiles()) {
    if (!file.startsWith('pages') && !file.startsWith('components')) {
      continue;
    }
    for (const line of chineseStrings(readEts(file))) {
      if (line.includes('!') || line.includes('！')) {
        offenders.push(`${file}: ${line}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('EXP-REL-04 发布配置：开发登录关闭，接口地址与华为作用域已配置', () => {
  const config = readEts('services/Config.ets');
  assert.ok(/ALLOW_DEV_LOGIN: boolean = false/.test(config), '发布构建必须关闭开发登录');
  assert.ok(/API_BASE: string = 'https?:\/\/[^']+'/.test(config));
  assert.ok(config.includes("HUAWEI_SCOPES: string[] = ['openid', 'profile']"));
  const moduleJson = readEts('../module.json5').replace(/\/\/.*$/gm, '');
  assert.ok(!moduleJson.includes('YOUR_AGC_CLIENT_ID'), 'client_id 不能是占位符');
  assert.ok(readEts('pages/LoginPage.ets').includes('if (AppConfig.ALLOW_DEV_LOGIN)'));
  assert.ok(readEts('services/AuthService.ets').includes('if (!AppConfig.ALLOW_DEV_LOGIN)'));
});

test('EXP-TRACK-01 轨迹起终点标记：资源存在，终点跟随最新定位', () => {
  const rawDir = path.join(RESOURCES_DIR, 'rawfile', 'map');
  assert.ok(fs.existsSync(path.join(rawDir, 'start.png')), '缺少起点标记 start.png');
  assert.ok(fs.existsSync(path.join(rawDir, 'end.png')), '缺少终点标记 end.png');

  const canvas = readEts('components/MapCanvas.ets');
  assert.ok(canvas.includes("'map/start.png'"));
  // 当前位置改成方向标：终点用 heading.png 并按走向旋转。
  assert.ok(canvas.includes("'map/heading.png'"), '终点要用方向标图标');
  assert.ok(canvas.includes('setRotation'), '方向标要按方位角旋转');
  assert.ok(canvas.includes('Geo.bearing('), '方位角取最后一段的方向');
  assert.ok(fs.existsSync(path.join(rawDir, 'heading.png')), '缺少方向标 heading.png');
  assert.ok(canvas.includes('moveTrackEnd(lat: number, lng: number)'));
  assert.ok(canvas.includes('this.updateTrackMarkers(points);'));
  assert.ok(canvas.includes('this.ensureTrackMarker(true, points[0]);'));
  assert.ok(canvas.includes('this.ensureTrackMarker(false, last);'));

  const workout = readEts('pages/WorkoutPage.ets');
  assert.ok(workout.includes('this.bridge.moveTrackEnd(this.snap.lastLat, this.snap.lastLng);'));
});

test('EXP-TRACK-02 “收起”只返回地图，不暂停也不结束', () => {
  const workout = readEts('pages/WorkoutPage.ets');
  assert.ok(workout.includes("AppIcon({ name: 'back'"));
  assert.ok(workout.includes("AppText({ text: '收起'"));
  assert.ok(workout.includes(".accessibilityText('收起到地图')"));
  assert.ok(workout.includes('Nav.pop();'));
  // 收起按钮的点击块里不能出现 pause / finish。
  const start = workout.indexOf("AppText({ text: '收起'");
  const end = workout.indexOf(".onClick(() => {\n          Nav.pop();", start);
  assert.ok(start >= 0 && end > start);
  const block = workout.slice(start, end + 40);
  assert.ok(!block.includes('pause('));
  assert.ok(!block.includes('finish('));

  const map = readEts('pages/MapPage.ets');
  assert.ok(map.includes("Format.sportName(this.activeSport) + '正在记录 '"));
  assert.ok(map.includes('this.openWorkout();'));
});

test('EXP-TRACK-03 进程恢复：读取进行中记录并提示“已为你接上”', () => {
  const tracker = readEts('services/Tracker.ets');
  assert.ok(tracker.includes('async restoreIfNeeded()'));
  assert.ok(tracker.includes('LocalDb.get().getActiveSession(user.id)'));
  assert.ok(tracker.includes('Copy.processRestored(session.sport)'));
  assert.ok(readEts('entryability/EntryAbility.ets').includes('Tracker.get().restoreIfNeeded()'));
  assert.ok(readEts('pages/Index.ets').includes("route === 'workout' && store.active !== null"));
});

test('EXP-TRACK-04 自动暂停：只对跑步/步行，90 秒静止，触发一次短震动', () => {
  const tracker = readEts('services/Tracker.ets');
  assert.ok(tracker.includes('if (session.sport === Sport.Ride) {'));
  assert.ok(tracker.includes('return false;'));
  assert.ok(tracker.includes('TrackPolicy.AUTO_PAUSE_MS'));
  assert.ok(tracker.includes('Haptics.autoPause();'));
  assert.ok(tracker.includes('this.runQuiet(this.pause(true), \'auto pause\')'));
});

test('EXP-OFFLINE-01 离线/待确认：结果不丢、网络恢复自动重试、页面可手动重试', () => {
  const settlement = readEts('services/SettlementService.ets');
  assert.ok(settlement.includes('session.result = TerritoryResult.Offline;'));
  assert.ok(settlement.includes('session.pendingSync = true;'));
  assert.ok(settlement.includes('session.finishPending = true;'));
  assert.ok(settlement.includes('async retryPending()'));

  const sync = readEts('services/SyncService.ets');
  assert.ok(sync.includes("netConnection.on('netAvailable'"));
  assert.ok(sync.includes('SettlementService.get().retryPending()'));

  const page = readEts('pages/SettlementPage.ets');
  assert.ok(page.includes('}, 10000);'));
  assert.ok(page.includes("Text('先去看记录')"));
  assert.ok(page.includes("label: this.retrying ? '正在确认…' : '重新尝试'"));

  assert.ok(readEts('pages/RecordsPage.ets').includes("Text('领地待确认')"));
  assert.ok(readEts('pages/RecordDetailPage.ets').includes("'重新确认领地'"));
});

test('EXP-NOTI-07 点通知：标已读、切层、框住范围；范围失效时提示', () => {
  const page = readEts('pages/NotificationsPage.ets');
  assert.ok(page.includes("AppStorage.setOrCreate<string>('focusSport'"));
  assert.ok(page.includes("AppStorage.setOrCreate<number[]>('focusBbox'"));
  assert.ok(page.includes('store.focusGeometry = this.rectangleOf(box);'));
  assert.ok(page.includes("AppStorage.setOrCreate<number>('homeTabIndex', 0);"));
  assert.ok(page.includes('Copy.territoryGone()'));
  assert.ok(page.includes('ApiClient.get().readNotification(item.id)'));
});

test('EXP-REC-08 记录筛选：分组 ForEach 的 key 必须随筛选与组内容变化', () => {
  const page = readEts('pages/RecordsPage.ets');
  for (const label of ["this.filterChip('run', '跑步')", "this.filterChip('ride', '骑行')",
    "this.filterChip('walk', '步行')"]) {
    assert.ok(page.includes(label), `筛选条缺少 ${label}`);
  }
  // ArkUI 的 ForEach 非首次渲染按 key 复用组件：key 已存在就直接渲染旧组件，
  // 不再执行 itemGenerator。只拿月份当 key，切层/加载更多/结果变化都不会刷新。
  assert.ok(page.includes('=> this.groupKey(group)'), '按月分组的 ForEach 必须用 groupKey');
  assert.ok(!page.includes('=> group.label'), '分组 key 不能只用月份');

  const helper = /private groupKey\(group: RecordGroup\): string \{[\s\S]*?\n  \}/.exec(page);
  assert.ok(helper !== null, '缺少 groupKey');
  const body = helper[0];
  assert.ok(body.includes('this.filter'), 'groupKey 必须包含筛选条件');
  assert.ok(body.includes('group.count'), 'groupKey 必须包含组内条数（加载更多）');
  assert.ok(body.includes('item.id') && body.includes('item.result'),
    'groupKey 必须包含组内记录的 id 与结果（结算后待确认→已圈地要能刷新）');
});

test('EXP-REC-09 删除记录后不会被云端合并补回来：本机墓碑 + 合并时跳过', () => {
  const records = readEts('services/RecordsService.ets');
  // 列表合并云端记录时，必须跳过本机删过的 serverId。
  assert.ok(records.includes('listDeletedSessionIds'), '列表要读本机删除标记');
  assert.ok(records.includes('deletedIds.has(summary.id)'), '云端合并要跳过已删除的记录');
  // 删除时要写墓碑，再尽力删服务端。
  const del = /async delete\(localId: string\)[\s\S]*?\n  \}/.exec(records);
  assert.ok(del !== null, '缺少 delete()');
  assert.ok(del[0].includes('markSessionDeleted'), '删除记录要写墓碑');
  assert.ok(del[0].indexOf('markSessionDeleted') < del[0].indexOf('deleteSession(session.serverId)'),
    '先写墓碑，再尽力删服务端');
  // 从详情页删除是 pop 回来的，记录页不会重新挂载，必须发事件让它刷新。
  assert.ok(del[0].includes('EventBus.emit(Events.SESSIONS'), '删除后要通知记录页刷新');

  const db = readEts('services/LocalDb.ets');
  for (const text of [
    "const TABLE_DELETED: string = 'deleted_session';",
    'CREATE TABLE IF NOT EXISTS deleted_session',
    'async markSessionDeleted(serverId: string, userId: string)',
    'async listDeletedSessionIds(userId: string)',
    'LocalDb.CREATE_DELETED'
  ]) {
    assert.ok(db.includes(text), `LocalDb 缺少：${text}`);
  }
  // 换账号/注销时删标记也要跟着清，否则同一台机器换账号会误删别人的记录。
  assert.ok(db.includes("new relationalStore.RdbPredicates(TABLE_DELETED)"));
});

test('EXP-RECLAIM-01 精确夺回：有失地几何按真实求交，无几何退回 bbox', () => {
  const settlement = readHarmony('../../code/server/src/settlement.js');
  assert.ok(settlement.includes('export function lostCoverageRatio'), '缺少覆盖率函数');
  assert.ok(settlement.includes('intersectionAreaM2(precise, closureGeometry)'), '按真实多边形求交');
  assert.ok(settlement.includes('geometry: territory.geometry'), '整块失去时要把几何写进通知');
  assert.ok(settlement.includes('lostCoverageRatio(lost, closure.geometry, closureBox)'),
    '夺回判定要走覆盖率函数');

  const store = readHarmony('../../code/server/src/store.js');
  assert.ok(store.includes('geometry = null'), 'addNotification 要接收几何');
  const mirror = readHarmony('../../code/server/src/pg-mirror.js');
  assert.ok(mirror.includes('geometry = EXCLUDED.geometry'), '镜像要同步通知几何');
  const hydrate = readHarmony('../../code/server/src/pg-primary.js');
  assert.ok(hydrate.includes('geometry: jsonValue(row.geometry, null)'));
  const schema = readHarmony('../../code/server/schema.sql');
  assert.ok(schema.includes('geometry jsonb'), 'notifications 要有 geometry 列');
});
test('EXP-CITY-01 城市印章：按城市聚合，护照页展示城市与面积', () => {
  const api = readHarmony('../../code/server/src/api.js');
  assert.ok(api.includes("'/me/city/stamps'"), '缺少城市印章接口');
  const service = readHarmony('../../code/server/src/city-stamps.js');
  assert.ok(service.includes('export function buildCityStamps'));
  assert.ok(service.includes('cityForGeometry'));

  const page = readEts('pages/PassportPage.ets');
  assert.ok(page.includes('城市印章'), '护照页要有城市印章文案');
  assert.ok(page.includes('this.cityStamps'), '护照页要渲染城市印章');
  assert.ok(page.includes('cityStamps()'), '页面要拉取城市印章');
  const client = readEts('services/ApiClient.ets');
  assert.ok(client.includes("'/me/city/stamps'"));
});
test('EXP-CITY-02 城市周报：本周各城市 gained/lost 与会话数', () => {
  const api = readHarmony('../../code/server/src/api.js');
  assert.ok(api.includes("'/me/city/weekly'"), '缺少城市周报接口');
  const service = readHarmony('../../code/server/src/city-weekly.js');
  assert.ok(service.includes('export function buildCityWeekly'));
  assert.ok(service.includes('cityOfBbox'));
  const page = readEts('pages/PassportPage.ets');
  assert.ok(page.includes('本周城市战绩'), '护照页要有本周城市战绩');
  assert.ok(page.includes('this.weekly.cities'), '页面要渲染周报城市列表');
  const client = readEts('services/ApiClient.ets');
  assert.ok(client.includes("'/me/city/weekly'"));
});
test('EXP-STAMP-01 落印面板：影响领地数、赛季分与名次分段浮现', () => {
  const page = readEts('pages/SettlementPage.ets');
  for (const text of ['本次影响 ', '赛季 +', '本周第 ', 'stampStage']) {
    assert.ok(page.includes(text), `结算页缺少：${text}`);
  }
  assert.ok(page.includes('this.stampStage = 1;'), '分段浮现要推进到第 1 段');
  // 落印视觉三段：纸色蒙版（轨迹淡出）/ 渗墨 / 印章边缘收紧
  for (const state of ['stampWash', 'inkScale', 'inkOpacity', 'ringProgress']) {
    assert.ok(page.includes(state), '落印缺少视觉状态：' + state);
  }
  assert.ok(page.includes('.blur(10)'), '渗墨要有柔边');
  assert.ok(page.includes('this.stampWash * 0.32'), '纸色蒙版要盖住轨迹');
  assert.ok(page.includes('settings.reduceMotion'), '减少动效要直接给终态');
  assert.ok(page.includes('this.stampStage = 2;'), '分段浮现要推进到第 2 段');

  const types = readEts('common/Types.ets');
  for (const field of ['affectedTerritoryCount', 'seasonPoints', 'seasonRank']) {
    assert.ok(types.includes(field), `FinishResponse 缺少：${field}`);
  }

  const db = readEts('services/LocalDb.ets');
  for (const column of ["'affected_count'", "'season_points'", "'season_rank'"]) {
    assert.ok(db.includes(column), `local_session 缺少列：${column}`);
  }

  const api = readHarmony('../../code/server/src/api.js');
  for (const field of ['affectedTerritoryCount', 'seasonPoints', 'seasonRank']) {
    assert.ok(api.includes(field), `finish 响应缺少：${field}`);
  }
});
test('EXP-PG-01 PG 主写：启动回读、写穿透、JSON 降为快照', () => {
  const store = readHarmony('../../code/server/src/store.js');
  assert.ok(store.includes('hydrateFromPg'), 'store 要支持从 PG 回读');
  assert.ok(store.includes('pgModeRequested'), 'store 要识别主写开关');
  assert.ok(store.includes('seedPgBaseline(db)'), '回读后要把快照记为镜像基线');
  const pgWrite = store.indexOf('await writePgSnapshot(db)');
  const jsonWrite = store.indexOf('await writeJsonSnapshot()');
  assert.ok(pgWrite > 0 && jsonWrite > 0, '主写路径要同时有 PG 与 JSON 落库');
  assert.ok(pgWrite < jsonWrite, '先写 PG 事务，成功后再写 JSON 快照');

  const server = readHarmony('../../code/server/src/server.js');
  assert.ok(server.includes('await store.ready()'), '启动前要等回读完成');
  assert.ok(server.includes("PG_PRIMARY === '1'"), '用 PG_PRIMARY 开关');

  const pg = readHarmony('../../code/server/src/pg-primary.js');
  assert.ok(pg.includes('export function buildSnapshotFromRows'), '行映射要可单测');
  assert.ok(pg.includes('ST_AsGeoJSON(geom)'), '领地几何从 PostGIS 读回');
  assert.ok(pg.includes('export async function readPgSnapshot'), '要有整份回读');
});
test('EXP-BATTLE-01 战报在 WebView 里渲染，导出 1080×1440 并可系统分享', () => {
  const page = readEts('pages/BattleReportPage.ets');
  const bridge = readEts('services/BattleBridge.ets');
  assert.ok(page.includes("$rawfile('battle-report/index.html')"), '战报走 Web 容器渲染');
  assert.ok(page.includes('javaScriptProxy('), '容器注入原生桥');
  assert.ok(bridge.includes('capturePage'), '导出走原生截图');
  // ArkWeb asyncMethodList 会调用到原生，但 Promise 的字符串返回值不回传 JS（EXPORT_EMPTY）。
  // capturePage 必须放同步 methodList，返回预截图文件路径；异步截图走 precapture。
  assert.ok(/methodList:\s*\[[^\]]*'capturePage'/.test(page), 'capturePage 走同步 methodList');
  assert.ok(!/asyncMethodList:\s*\[[^\]]*'capturePage'/.test(page),
    'capturePage 不能留在 asyncMethodList（返回值不回传）');
  assert.ok(bridge.includes('lastShotPath') && /capturePage\(_options: string\):\s*string/.test(bridge),
    'capturePage 同步接收 rect 并返回 @file 路径');
  assert.ok(bridge.includes('getSync(') && bridge.includes('packToFile'), '截图/裁剪同步、打包异步');
  assert.ok(bridge.includes('precapture'), '页面就绪/底图更新后先预截图');
  // 导出尺寸与 Android/PRD 对齐：1080×1440，不是设备密度推导出的 600 宽。
  assert.ok(bridge.includes('const EXPORT_WIDTH: number = 1080') &&
    bridge.includes('const EXPORT_HEIGHT: number = 1440'), '导出固定 1080×1440');
  assert.ok(bridge.includes("'capturePage resized '"), '日志记录最终导出尺寸');
  assert.ok(bridge.includes('packToFile') && bridge.includes('quality: 65'), 'JPEG q65 落盘');
  // debug 取证：同一份 bytes 落 base64 + meta，verifier 可 cat/recv 后本地解码量尺寸。
  assert.ok(bridge.includes("const EXPORT_DUMP_B64: string = 'battle-shot-last.b64'"),
    'base64 取证文件名固定');
  assert.ok(bridge.includes('width: width') && bridge.includes('height: height') &&
    bridge.includes('sha256: sha256'), 'meta 含宽高与 sha256');
  assert.ok(bridge.includes('const DEBUG_DUMP_EXPORT: boolean = BuildProfile.DEBUG'),
    '取证仅 debug 构建默认开启');
  assert.ok(bridge.includes('systemShare.ShareController'), '走系统分享面板');
  assert.ok(bridge.includes('systemShare.SharedRecord'), '分享记录用 SharedRecord');
  // 分享类型跟随文件扩展名：jpg 用 general.jpg，png 用 general.png
  assert.ok(bridge.includes("isJpeg ? 'general.jpg' : 'general.png'"), '分享类型跟随导出格式');
  const exportFlow = fs.readFileSync(
    path.join(RESOURCES_DIR, 'rawfile', 'battle-report', 'src', 'export-flow.js'), 'utf8');
  assert.ok(exportFlow.includes('width: 1080') && exportFlow.includes('height: 1440'),
    '3:4 导出仍是 1080×1440');
});
test('战报圈内地图开关：无底图或无轮廓都必须置灰（补 EXP-BATTLE-05 的开关可用性）', () => {
  const report = fs.readFileSync(
    path.join(RESOURCES_DIR, 'rawfile', 'battle-report', 'src', 'report.js'), 'utf8');
  const mapLib = fs.readFileSync(
    path.join(RESOURCES_DIR, 'rawfile', 'battle-report', 'src', 'battle-map.js'), 'utf8');
  const page = fs.readFileSync(
    path.join(RESOURCES_DIR, 'rawfile', 'battle-report', 'index.html'), 'utf8');

  // 开关可用性必须同时看底图地址与卡面轮廓：禁止 `disabled = !url` 这种只看地址的写法。
  assert.ok(mapLib.includes('export function isMapPhotoUsable'), '要有统一的可用性判定');
  assert.ok(mapLib.includes('export function isRingUsable'), '轮廓有效性要能单独判');
  assert.ok(/isMapPhotoUsable\(\s*url\s*,\s*ringPoints\s*\)/.test(report),
    'renderMapPhoto 用 isMapPhotoUsable(url, ringPoints) 判可用');
  assert.ok(report.includes('mapSwitch.disabled = !usable'), '开关置灰看 usable（url + 轮廓）');
  assert.ok(!/mapSwitch\.disabled\s*=\s*!url\b/.test(report),
    '禁止只按 url 置灰（轮廓缺失时会「开关亮着、圈内被拉满」）');
  // 轮廓不可用时要给可读提示，而不是让用户对着灰开关猜。
  assert.ok(report.includes("byId('mapHint')"), '渲染层引用提示节点');
  assert.ok(page.includes('id="mapHint"') && page.includes('这块地没有轮廓，画不了圈内地图'),
    '开关旁有「无轮廓」提示文案');
});
test('EXP-REC-11 记录回看把分段连成一条线：暂停/丢星不再留断点', () => {
  const canvas = readEts('components/MapCanvas.ets');
  // drawTrack 增加 bridgeGaps 参数，并按它决定是否忽略 segment。
  const signature = /drawTrack\(points: TrackPoint\[\], sport: Sport,[\s\S]{0,120}?\): void \{/.exec(canvas);
  assert.ok(signature !== null, '找不到 drawTrack');
  assert.ok(signature[0].includes('bridgeGaps: boolean = false'), 'drawTrack 要支持 bridgeGaps');
  assert.ok(canvas.includes('const key: number = bridgeGaps ? 0 : point.segment;'),
    'bridgeGaps 时忽略 segment 分组');

  const detail = readEts('pages/RecordDetailPage.ets');
  assert.ok(detail.includes('bridge.drawTrack(this.points, session.sport, false, true)'),
    '记录详情要按一条线画');

  // 运动中仍然分段：缺口代表真的没记录到，不能连起来。
  const workout = readEts('pages/WorkoutPage.ets');
  assert.ok(workout.includes('this.bridge.drawTrack(points, this.sport, true)'),
    '运动中保持分段绘制');
});

test('EXP-REC-12 记录读取失败有独立重试，不把错误伪装成空记录', () => {
  const page = readEts('pages/RecordsPage.ets');
  assert.ok(page.includes('@State loadFailed: boolean = false'), '缺少读取失败状态');
  assert.ok(page.includes("message: '记录没有读出来，请再试一次'"), '失败态要有解释');
  assert.ok(page.includes("actionLabel: '重试'"), '失败态要能重试');
  assert.ok(page.includes('this.loadFailed = false;'), '重试前要清掉失败态');
  assert.ok(page.includes('SkeletonList({ rows: 5, rowHeight: 72 })'), '首次读取保留骨架');
});

test('EXP-AUTH-09 华为登录失败给原因不给码：码进日志，界面只讲原因', () => {
  const auth = readEts('services/AuthService.ets');
  assert.ok(auth.includes("'login failed: code='"), '登录失败必须把 Account Kit 错误码写进日志');
  assert.ok(auth.includes('Copy.loginFailureReason(code)'), '界面文案必须走 Copy.loginFailureReason');
  assert.ok(!auth.includes('huaweiErrorHint'), '错误码映射应放在 Copy，不要留在服务里');
  // 界面提示里不能拼错误码（用户看不懂，也不该看到）。
  assert.ok(!auth.includes('华为账号登录没有完成（'), '提示里不要再拼错误码');

  const copy = readEts('common/Copy.ets');
  for (const code of ['1001500001', '1001502001', '1001502003', '1001502005', '1001502009',
    '1001502014']) {
    assert.ok(copy.includes(code), `Copy 缺少错误码 ${code} 的对应文案`);
  }
  assert.ok(copy.includes("'华为账号登录没有完成，请稍后重试'"), '未知错误码也要有通用文案');

  // 网络抖动/超时不应该把已经登录的用户踢回登录页：只有 401 才清 token。
  assert.ok(auth.includes("if (code === 'UNAUTHORIZED') {"), 'restoreSession 只在 401 时清登录态');
  assert.ok(auth.includes('restoreSession offline, use cached profile'),
    '其它失败用上次的用户快照进主界面');
  assert.ok(auth.includes("'restoreSession /me failed: '"), 'restoreSession 失败要记录错误码');
  // 反过来，token 真失效时不能继续用旧快照渲染「我的」（会显示成 0 块）。
  assert.ok(auth.includes("error.code === 'UNAUTHORIZED'"), 'refreshMe 收到 401 要处理登录态失效');
  assert.ok(auth.includes('expireSession'), '登录态失效要清 token 并回登录页');

  const page = readEts('pages/LoginPage.ets');
  assert.ok(page.includes('message = error.message'), '登录页要展示 AppError 的 message');
  assert.ok(page.includes("error.code === 'LOGIN_CANCEL'"), '取消登录要与失败区分');
});

test('EXP-REL-05 发布 / 部署脚本内置体验门禁，失败会中止', () => {
  const start = readHarmony('../../deploy/start.ps1');
  const deploy = readHarmony('../../deploy/prod/deploy.ps1');
  for (const [name, script] of [['deploy/start.ps1', start], ['deploy/prod/deploy.ps1', deploy]]) {
    assert.ok(script.includes('test\\run-all.mjs'), `${name} 未接入测试入口`);
    assert.ok(script.includes('--gate'), `${name} 未使用 --gate`);
    assert.ok(script.includes('LASTEXITCODE'), `${name} 未检查门禁退出码`);
  }
  assert.ok(deploy.includes('LE_TEST_DEVICE'), 'deploy.ps1 未支持真机门禁');
  assert.ok(start.includes('Experience test gate failed'), 'start.ps1 失败时应中止启动');
  assert.ok(deploy.includes('experience test gate failed'), 'deploy.ps1 失败时应中止发布');

  const rootPackage = JSON.parse(readHarmony('../../package.json'));
  assert.equal(rootPackage.scripts.test, 'node test/run-all.mjs');
  assert.equal(rootPackage.scripts['test:gate'], 'node test/run-all.mjs --gate');
});

test('EXP-MAP-11 领地加载失败不遮挡地图：缓存先画、顶部提示可重试', () => {
  const page = readEts('pages/MapPage.ets');
  assert.ok(page.includes('private async drawCachedThenLoad(box: number[] | null, zoom: number)'));
  assert.ok(page.includes('await TerritoryService.get().drawCached(this.sport);'));
  assert.ok(page.includes('Copy.networkError()'));
  assert.ok(page.includes("Text('重试')"));
  assert.ok(page.includes('this.loadCurrentViewport();'));
  assert.ok(page.includes('Copy.territoriesTruncated()'));
});
