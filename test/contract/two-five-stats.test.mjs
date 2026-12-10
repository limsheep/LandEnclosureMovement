/**
 * 源码契约 · 2.5 统计口径与编年史（用户反馈 1/2/3）
 *
 * 1. 鸿蒙与安卓的面积、距离必须用同一套舍入与分档规则；
 * 2. 同一份服务端面积在两端格式化后必须完全一致；
 * 3. 编年史事件必须能说出「谁」：创建者、划转前后主人、改名/换徽记的人。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { ROOT } from '../lib/paths.mjs';

const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const HARMONY_FORMAT = read('code/harmony/entry/src/main/ets/common/Format.ets');
const ANDROID_GEO = read('code/android/app/src/main/kotlin/com/landenclosure/app/data/Geo.kt');
const ANDROID_MODELS = read('code/android/app/src/main/kotlin/com/landenclosure/app/data/Models.kt');
const ANDROID_CHRONICLE = read(
  'code/android/app/src/main/kotlin/com/landenclosure/app/ui/screens/ChronicleScreen.kt'
);
const ANDROID_MAP = read('code/android/app/src/main/kotlin/com/landenclosure/app/ui/screens/MapScreen.kt');
const HARMONY_CHRONICLE = read('code/harmony/entry/src/main/ets/pages/ChroniclePage.ets');
const HARMONY_SHEET = read('code/harmony/entry/src/main/ets/components/TerritorySheet.ets');
const HARMONY_TYPES = read('code/harmony/entry/src/main/ets/common/Types.ets');
const SERVER_STORE = read('code/server/src/store.js');
const SERVER_SETTLEMENT = read('code/server/src/settlement.js');

function harmonyArea() {
  return HARMONY_FORMAT.split('static area(areaM2: number): string {')[1].split('  /** 带正负号的面积')[0];
}

function harmonyDistance() {
  return HARMONY_FORMAT.split('static distance(distanceM: number): string {')[1].split('  /** 运动中大计时')[0];
}

function androidArea() {
  return ANDROID_GEO.split('fun formatArea(areaM2: Double): String {')[1].split('private fun thousands')[0];
}

function androidDistance() {
  return ANDROID_GEO.split('fun formatDistance(meters: Double): String = when {')[1].split('fun formatArea')[0];
}

test('EXP-STATS-01 两端面积规则一致：四舍五入、10,000 m² 分档、千分位、两位小数', () => {
  const harmony = harmonyArea();
  const android = androidArea();

  for (const [name, source] of [['鸿蒙', harmony], ['安卓', android]]) {
    assert.match(source, /Math\.round|round\(/, `${name}面积必须先四舍五入`);
    assert.ok(!source.includes('toInt()'), `${name}面积不能用 toInt() 截断`);
    assert.ok(source.includes('10000'), `${name}面积分档阈值必须是 10000 m²`);
    assert.match(source, /m²/, `${name}面积要输出 m²`);
    assert.match(source, /km²/, `${name}面积要输出 km²`);
    assert.ok(!source.includes('公顷'), `${name}面积不再用公顷`);
  }
  assert.match(harmony, /thousands\(/, '鸿蒙 m² 档要带千分位');
  assert.match(android, /thousands\(/, '安卓 m² 档要带千分位');
  assert.match(harmony, /toFixed\(2\)/, '鸿蒙 km² 档保留两位');
  assert.match(android, /"\.2f km²"|%\.2f/, '安卓 km² 档保留两位');
});

test('EXP-STATS-02 两端距离规则一致：不足 1 km 取整米，否则两位小数公里', () => {
  const harmony = harmonyDistance();
  const android = androidDistance();

  for (const [name, source] of [['鸿蒙', harmony], ['安卓', android]]) {
    assert.ok(source.includes('1000'), `${name}距离分档阈值必须是 1000 m`);
    assert.match(source, /round|Math\.round/, `${name}米档要四舍五入`);
    assert.match(source, /toFixed\(2\)|%\.2f/, `${name}公里档保留两位`);
    assert.ok(!source.includes('%.1f'), `${name}不能再出现一位小数公里`);
    assert.ok(!source.includes('10000 ->'), `${name}不能再有 10 km 的单独分支`);
  }
});

test('EXP-STATS-03 领地版本号不再冒充「收口次数」', () => {
  assert.ok(!ANDROID_MAP.includes('StatBlock("收口", "${territory.revision} 次"'), '安卓领地卡不能用 revision 当收口次数');
  assert.match(ANDROID_MAP, /StatBlock\("版本", "第 \$\{territory\.revision\} 版"/, '安卓领地卡要显示第 N 版');
  assert.ok(
    !ANDROID_CHRONICLE.includes('收口 ${current.revision} 次'),
    '安卓编年史标题不能用 revision 当收口次数'
  );
  assert.match(ANDROID_CHRONICLE, /第 \$\{current\.revision\} 版/, '安卓编年史标题要显示第 N 版');
  assert.match(
    HARMONY_CHRONICLE,
    /第 ' \+ territory\.revision\.toString\(\) \+ ' 版'/,
    '鸿蒙编年史标题要显示第 N 版'
  );
});

test('EXP-CHRON-01 编年史事件读取时补昵称，旧数据也能显示「谁」', () => {
  assert.match(SERVER_STORE, /lineageEventsView\(events\)/, 'store 要有 lineageEventsView');
  const view = SERVER_STORE.split('lineageEventsView(events) {')[1].split('territoryView(territory)')[0];
  assert.match(view, /view\.nickname = this\.displayName\(event\.userId/, '要按 userId 回填 nickname');
  assert.match(view, /view\.fromNickname = this\.displayName\(event\.fromUserId/, '要回填 fromNickname');
  assert.match(view, /view\.toNickname = this\.displayName\(event\.toUserId/, '要回填 toNickname');
  assert.match(SERVER_STORE, /lineageEvents: this\.lineageEventsView\(territory\.lineageEvents\)/, 'territoryView 要用带昵称的事件');
  assert.match(
    SERVER_SETTLEMENT,
    /lineageEvents: \[\{ at: nowIso, type: 'created', userId: user\.id \}\]/,
    '首次落印要记下创建者 userId'
  );
});

test('EXP-STATS-04 我的页总里程走同一个格式化器，不再各写小数位', () => {
  const harmonyMine = read('code/harmony/entry/src/main/ets/pages/MinePage.ets');
  const androidMine = read(
    'code/android/app/src/main/kotlin/com/landenclosure/app/ui/screens/MineScreen.kt'
  );
  assert.match(harmonyMine, /Format\.distance\(this\.totalDistanceM\(\)\)/, '鸿蒙总里程要用 Format.distance');
  assert.match(androidMine, /formatDistance\(totalDistance\)/, '安卓总里程要用 formatDistance');
  assert.ok(!/totalDistance.*toFixed\(/.test(androidMine), '安卓不能自己 toFixed 总里程');
  assert.ok(!/totalDistance.*\.toInt\(\)/.test(androidMine), '安卓不能自己取整总里程');
  // 两端都从服务端的同一份 distanceM 求和
  assert.match(harmonyMine, /layerOf\(this\.layers, Sport\.Run\)\.distanceM/, '鸿蒙按层求和');
  assert.match(androidMine, /allLayers\.sumOf \{ it\.distanceM \}/, '安卓按层求和');
});

test('EXP-CHRON-02 两端编年史都渲染「谁」', () => {
  for (const field of ['nickname', 'fromNickname', 'toNickname']) {
    assert.ok(HARMONY_TYPES.includes(`${field}: string = ''`), `鸿蒙事件模型缺少 ${field}`);
    assert.ok(ANDROID_MODELS.includes(`val ${field}: String = ""`), `安卓事件模型缺少 ${field}`);
  }
  assert.match(HARMONY_CHRONICLE, /private eventActor\(event: TerritoryLineageEvent\)/, '鸿蒙要有 eventActor');
  assert.match(ANDROID_MODELS, /fun actor\(\): String = when \(type\)/, '安卓事件要有 actor()');
  assert.match(HARMONY_CHRONICLE, /private eventMeta\(event: TerritoryLineageEvent\)/, '鸿蒙事件副标题要拼上作者');
  assert.match(ANDROID_CHRONICLE, /event\.actor\(\)/, '安卓编年史要显示作者');
  assert.match(HARMONY_SHEET, /private eventActor\(event: TerritoryLineageEvent\)/, '鸿蒙领地卡编年史也要显示作者');
});

test('EXP-CHRON-03 编年史渲染对缺失昵称做兜底，不裸读 length', () => {
  for (const [name, source] of [['鸿蒙编年史页', HARMONY_CHRONICLE], ['鸿蒙领地名片', HARMONY_SHEET]]) {
    assert.ok(
      !/event\.(nickname|fromNickname|toNickname)\.length/.test(source),
      `${name}不能直接读 event.nickname.length，旧数据缺字段会闪退`
    );
    assert.match(source, /event\.nickname \?\? ''/, `${name}的 nickname 要用 ?? '' 兜底`);
    assert.match(source, /event\.fromNickname \?\? ''/, `${name}的 fromNickname 要用 ?? '' 兜底`);
    assert.match(source, /event\.toNickname \?\? ''/, `${name}的 toNickname 要用 ?? '' 兜底`);
  }
});
