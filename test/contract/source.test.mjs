/**
 * 源码契约 · 权限、隐私、无障碍、导航、发布配置与关键接线
 *
 * 对应用例：EXP-PRIV-01~03、EXP-A11Y-01~03、EXP-NAV-01~02、
 * EXP-STYLE-01~02、EXP-REL-04、EXP-TRACK-01~04、EXP-OFFLINE-01、
 * EXP-NOTI-07、EXP-MAP-11。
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
  assert.ok(sheet.includes("accessibilityText('关闭')"));
  assert.ok(sheet.includes("accessibilityText('放弃这块领地')"));
});

test('EXP-A11Y-02 点击目标不小于 40×40，主按钮 48 高、24 圆角', () => {
  const map = readEts('pages/MapPage.ets');
  const workout = readEts('pages/WorkoutPage.ets');
  const sheet = readEts('components/TerritorySheet.ets');
  const button = readEts('components/PrimaryButton.ets');

  assert.ok(map.includes('Metric.TOUCH_MIN'));
  assert.ok(map.includes('Metric.START_BUTTON'));
  assert.ok(workout.includes('Metric.TOUCH_MIN'));
  assert.ok(sheet.includes('Metric.TOUCH_MIN'));
  assert.ok(button.includes('.height(48)'));
  assert.ok(button.includes('.borderRadius(24)'));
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

test('EXP-NAV-01 所有 Nav 目标都注册了页面，导航常量与文件名一致', () => {
  const nav = readEts('services/Nav.ets');
  const index = readEts('pages/Index.ets');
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
  // 记录/我的 是 Tab 内容，不作为导航目标压栈。
  assert.ok(!index.includes('Nav.RECORDS'));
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
  assert.ok(canvas.includes("'map/end.png'"));
  assert.ok(canvas.includes('moveTrackEnd(lat: number, lng: number)'));
  assert.ok(canvas.includes('this.updateTrackMarkers(points);'));
  assert.ok(canvas.includes('this.ensureTrackMarker(true, points[0]);'));
  assert.ok(canvas.includes('this.ensureTrackMarker(false, points[points.length - 1]);'));

  const workout = readEts('pages/WorkoutPage.ets');
  assert.ok(workout.includes('this.bridge.moveTrackEnd(this.snap.lastLat, this.snap.lastLng);'));
});

test('EXP-TRACK-02 “收起”只返回地图，不暂停也不结束', () => {
  const workout = readEts('pages/WorkoutPage.ets');
  assert.ok(workout.includes("Text('‹ 收起到地图')"));
  assert.ok(workout.includes('Nav.pop();'));
  // 收起按钮的点击块里不能出现 pause / finish。
  const start = workout.indexOf("Text('‹ 收起到地图')");
  const end = workout.indexOf(".onClick(() => {\n            Nav.pop();", start);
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
