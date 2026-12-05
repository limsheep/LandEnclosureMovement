/**
 * 源码契约 · 2.3 体验修正
 *
 * 对应用例：EXP-REC-13、EXP-REC-14、EXP-MAP-17、EXP-MAP-18、EXP-CITY-03、
 * EXP-EMPTY-01。只守结构：文案入口、折叠阈值、可关提示与空态的第二行说明；
 * 视觉效果与真机操作由截图和人工清单覆盖。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readEts, chineseStrings } from '../lib/source.mjs';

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
const SEASON = readEts('pages/SeasonPage.ets');
const SETTINGS = readEts('pages/SettingsPage.ets');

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
  assert.ok(MINE.includes('sectionLabel('), '入口需要分组标签');
  assert.ok(MINE.includes("this.sectionLabel('我的记录')"), '第一组是我的记录');
  assert.ok(MINE.includes("this.sectionLabel('消息与设置')"), '第二组是消息与设置');
  assert.ok(MINE.includes("this.sectionLabel('账号')"), '第三组是账号');
  assert.ok(MINE.includes('.constraintSize({ minHeight: 56 })'), '入口行高降到 56');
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

test('EXP-SET-02 外观卡去掉空白演示块', () => {
  assert.ok(!SETTINGS.includes("Text('轻点翻面')"), '不再是「轻点翻面」');
  assert.ok(SETTINGS.includes("Text('看参数')"), '正面提示看参数');
  assert.ok(SETTINGS.includes("Text('回到预览')"), '背面提示回到预览');
  assert.ok(!SETTINGS.includes(".position({ x: 20, y: 58 })"), '空演示胶囊已移除');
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
  for (const page of [MINE, RECORDS, SEASON, PASSPORT]) {
    assert.ok(page.includes('.height(\'100%\')\n    .backgroundColor(this.tokens().canvas)') ||
      page.includes('.height(\'100%\')\n      .backgroundColor(this.tokens().canvas)'),
      '页面根容器统一用 canvas');
  }
});
