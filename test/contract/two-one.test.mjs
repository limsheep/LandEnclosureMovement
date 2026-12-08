/**
 * 源码契约 · 2.1 主题与 12 项手感
 *
 * 对应用例：EXP-UI-01 ~ EXP-UI-24。
 * 只验证「产品结构不允许被无意改掉」：主题入口、12 项宿主、迁移键、
 * 校准台与玻璃纪律；行为由 client-logic 与真机清单覆盖。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readEts } from '../lib/source.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { ETS_DIR } from '../lib/paths.mjs';

test('EXP-UI-01 外观设置：只剩显示项，透明度、动效、标签数量、恢复默认', () => {
  const page = readEts('pages/SettingsPage.ets');
  for (const text of [
    "sectionTitle('显示')",
    "'降低透明度'",
    "'减少动效'",
    "'地图标签数量'",
    "'恢复默认显示'",
    'ElasticSwitch',
    'LiquidSlider',
    'DrawCheck'
  ]) {
    assert.ok(page.includes(text), `设置页缺少：${text}`);
  }
  assert.ok(!page.includes('themeCard('), '2.4 起不再提供主题选择');
  assert.ok(!page.includes('ThemeService.options'), '设置页不再列主题');
});

test('EXP-UI-02 12 项手感各有组件与真实宿主', () => {
  const button = readEts('components/PrimaryButton.ets');
  assert.ok(button.includes('pressScale'));
  assert.ok(button.includes('TouchType.Down'));
  assert.ok(button.includes('MotionEngine.pressCurve()'));

  const toggle = readEts('components/ElasticSwitch.ets');
  assert.ok(toggle.includes('stretch'));
  assert.ok(toggle.includes('progress'));

  const check = readEts('components/DrawCheck.ets');
  assert.ok(check.includes('strokeDashOffset'));

  const segmented = readEts('components/SportSegmented.ets');
  assert.ok(segmented.includes('Ui31.sunken()'));

  const settlement = readEts('pages/SettlementPage.ets');
  assert.ok(settlement.includes('DrawCheck'));
  assert.ok(settlement.includes('RollingNumber'));
  assert.ok(settlement.includes('particleProgress'));

  const slider = readEts('components/LiquidSlider.ets');
  assert.ok(slider.includes('progress'));
  assert.ok(slider.includes('onChanged'));

  const number = readEts('components/RollingNumber.ets');
  assert.ok(number.includes('Animator.create'));

  const skeleton = readEts('components/SkeletonList.ets');
  assert.ok(skeleton.includes('Rect()'));

  const craft = readEts('pages/CraftBenchPage.ets');
  assert.ok(craft.includes('flipAngle'));

  const map = readEts('pages/MapPage.ets');
  assert.ok(map.includes('HamburgerButton'));
  assert.ok(map.includes('toolTray'));

  const season = readEts('pages/SeasonPage.ets');
  assert.ok(season.includes('bountyStack'));
  assert.ok(map.includes('sheetExpanded'));
});

test('EXP-UI-03 主题迁移键与默认液态玻璃', () => {
  const index = readEts('pages/Index.ets');
  for (const key of [
    'appearance.theme',
    'appearance.reduceTransparency',
    'appearance.noticeSeen',
    'appearance.migrated',
    'appearance.motion',
    'map.labelLimit'
  ]) {
    assert.ok(index.includes(key), `Index 缺少持久化键 ${key}`);
  }
  assert.ok(index.includes("PersistentStorage.persistProp<string>('appearance.theme', 'liquid_glass')"));
  const service = readEts('services/ThemeService.ets');
  assert.ok(service.includes('Themes.GLASS'));
  assert.ok(service.includes('reduceTransparency'));
  assert.ok(service.includes("tier() === 'C'"));
});

test('EXP-UI-04 地图工具：汉堡、图例/变化/对手/标签', () => {
  const map = readEts('pages/MapPage.ets');
  assert.ok(map.includes('open: this.menuOpen'));
  assert.ok(map.includes('变化图层'));
  assert.ok(map.includes('对手雷达'));
  assert.ok(map.includes('领地标签'));
  assert.ok(map.includes('legendVisible'));
  assert.ok(map.includes('Nav.push(Nav.SETTINGS)'));
  assert.ok(map.includes('新的外观：液态玻璃'));
});

test('EXP-UI-05 质感校准台：11 项、内部入口、可重放', () => {
  const page = readEts('pages/CraftBenchPage.ets');
  for (const title of [
    '按压回弹', '弹性开关', '绘制勾选', '点赞级落印', '液态滑块',
    '缓动数字', '等高骨架', '3D 翻面', '汉堡变形', '堆叠卡片', '分段抽屉'
  ]) {
    assert.ok(page.includes(title), `校准台缺少 ${title}`);
  }
  assert.ok(page.includes('CraftCard'));
  assert.ok(readEts('services/Nav.ets').includes('CRAFT_BENCH'));
  assert.ok(readEts('pages/Index.ets').includes('CraftBenchPage'));
  assert.ok(readEts('pages/SettingsPage.ets').includes('onVersionTap'));
});

test('EXP-UI-06 结算：勾选、数字、粒子、减少动效', () => {
  const page = readEts('pages/SettlementPage.ets');
  assert.ok(page.includes('DrawCheck({ checked: true'));
  assert.ok(page.includes('RollingNumber({'));
  assert.ok(page.includes('particleProgress'));
  assert.ok(page.includes('ForEach([0, 1, 2, 3, 4, 5]'));
  assert.ok(page.includes('reduceMotion'));
});

test('EXP-UI-07 骨架、卡组、分段抽屉', () => {
  assert.ok(readEts('pages/RecordsPage.ets').includes('SkeletonList'));
  assert.ok(readEts('pages/SeasonPage.ets').includes('this.bountyStack()'));
  assert.ok(readEts('pages/SeasonPage.ets').includes('PanDirection.Horizontal'));
  const map = readEts('pages/MapPage.ets');
  assert.ok(map.includes('sheetExpanded'));
  assert.ok(map.includes('PanDirection.Vertical'));
  assert.ok(map.includes('88%'));
  assert.ok(map.includes('45%'));
});

test('EXP-UI-08 玻璃纪律：厚度 token、降级与透明度开关', () => {
  const theme = readEts('common/Theme.ets');
  assert.ok(theme.includes('glassThin'));
  assert.ok(theme.includes('glassRegular'));
  assert.ok(theme.includes('glassThick'));
  const service = readEts('services/ThemeService.ets');
  assert.ok(service.includes('reduceTransparency'));
  assert.ok(service.includes('setTier'));
  assert.ok(readEts('pages/SettingsPage.ets').includes('已为当前设备优化透明度与模糊'));
});

test('EXP-UI-09 性能档位自动识别，且 C 档落到实体表面', () => {
  const profile = readEts('services/DeviceProfile.ets');
  assert.ok(profile.includes('performanceClass'));
  assert.ok(profile.includes("return 'C'"));
  assert.ok(profile.includes("return 'B'"));
  const service = readEts('services/ThemeService.ets');
  assert.ok(service.includes('DeviceProfile.detectTier()'));
  assert.ok(service.includes("tier() === 'C'"));
});

test('EXP-UI-10 P1 页面不再直接使用 2.0 paper/ink 资源色', () => {
  const pages = [
    'LoginPage.ets',
    'OnboardingPage.ets',
    'WorkoutPage.ets',
    'NotificationsPage.ets',
    'LeaderboardPage.ets',
    'ChroniclePage.ets',
    'BattleReportPage.ets',
    'ChangesPage.ets',
    'FeedbackPage.ets',
    'PrivacyPage.ets',
    'DeleteAccountPage.ets',
    'RecordDetailPage.ets',
    'LostPage.ets',
    'OpponentsPage.ets'
  ];
  for (const page of pages) {
    const source = readEts(`pages/${page}`);
    assert.ok(source.includes('ThemeService.tokens()'), `${page} 未接主题 token`);
    for (const forbidden of ["$r('app.color.paper')", "$r('app.color.ink')", "$r('app.color.sheet')"]) {
      assert.ok(!source.includes(forbidden), `${page} 仍直接引用 ${forbidden}`);
    }
  }
});

test('EXP-UI-11 深色模式可在校准台走查', () => {
  const page = readEts('pages/CraftBenchPage.ets');
  const service = readEts('services/ThemeService.ets');
  assert.ok(page.includes('ThemeService.setPreviewDark'));
  assert.ok(service.includes('setColorMode'));
  assert.ok(page.includes("this.dark ? '日' : '夜'"));
  assert.ok(page.includes("@StorageLink('app.dark')"));
});

test('EXP-UI-12 按压回弹：按下 0.96，松手弹性回 1', () => {
  const button = readEts('components/PrimaryButton.ets');
  assert.ok(button.includes('this.pressScale = Motion22.PRESS_SCALE'));
  assert.ok(button.includes('MotionEngine.pressCurve()'));
  assert.ok(button.includes('TouchType.Up'));
  assert.ok(button.includes('.scale({ x: this.pressScale'));
  assert.ok(button.includes('Motion22.INSTANT'));
});

test('EXP-UI-13 弹性开关：44×26、拖动拉长、到位回弹', () => {
  const toggle = readEts('components/ElasticSwitch.ets');
  assert.ok(toggle.includes('.width(44)'));
  assert.ok(toggle.includes('.height(26)'));
  assert.ok(toggle.includes('1 + 0.18 * k'));
  assert.ok(toggle.includes('.scale({ x: this.stretch'));
  assert.ok(toggle.includes('translate({ x: 18 * this.progress })'));
  assert.ok(toggle.includes('MotionEngine.toggleCurve()'));
});

test('EXP-UI-14 绘制勾选：44 长度路径、一笔画出', () => {
  const check = readEts('components/DrawCheck.ets');
  assert.ok(check.includes('CHECK_LENGTH: number = 44'));
  assert.ok(check.includes("commands('M 2 12 L 9 19 L 26 3')"));
  assert.ok(check.includes('strokeDashArray([CHECK_LENGTH, CHECK_LENGTH])'));
  assert.ok(check.includes('strokeDashOffset(this.dashOffset)'));
  assert.ok(check.includes('duration: ThemeService.reduceMotion() ? 120 : 260'));
});

test('EXP-UI-15 跟手波纹已移除：分段切换不再跟随触点扩散', () => {
  const segmented = readEts('components/SportSegmented.ets');
  assert.ok(!segmented.includes('rippleProgress'), '不再有波纹进度');
  assert.ok(!segmented.includes('onTouch'), '不再监听触点');
  assert.ok(segmented.includes('Format.sportName'), '三段切换本身保留');
  const craft = readEts('pages/CraftBenchPage.ets');
  assert.ok(!craft.includes('波纹'), '校准台不再有波纹演示');
});

test('EXP-UI-16 点赞级落印：6 颗粒子、克制时长', () => {
  const craft = readEts('pages/CraftBenchPage.ets');
  const settlement = readEts('pages/SettlementPage.ets');
  assert.ok(craft.includes('ForEach([0, 1, 2, 3, 4, 5]'));
  assert.ok(settlement.includes('ForEach([0, 1, 2, 3, 4, 5]'));
  assert.ok(settlement.includes('particleProgress'));
  assert.ok(settlement.includes('duration: 360, curve: Curve.Friction'));
});

test('EXP-UI-17 液态滑块：圆点、填充、数字同一进度', () => {
  const slider = readEts('components/LiquidSlider.ets');
  assert.ok(slider.includes('this.progress * this.trackWidth'));
  assert.ok(slider.includes('this.progress * (this.trackWidth - 24)'));
  assert.ok(slider.includes("Text(this.value.toString() + ' 个')"));
  assert.ok(slider.includes('onChanged: (value: number) => void'));
});

test('EXP-UI-18 缓动数字：600ms 先快后慢、最终值精确', () => {
  const number = readEts('components/RollingNumber.ets');
  assert.ok(number.includes('duration: 600'));
  assert.ok(number.includes('1 - Math.pow(1 - progress, 3)'));
  assert.ok(number.includes('this.display = next'));
  assert.ok(number.includes('animator.onFinish'));
  assert.ok(!number.includes('setInterval('));
});

test('EXP-UI-19 等高骨架：行高固定、内容到达不跳版', () => {
  const skeleton = readEts('components/SkeletonList.ets');
  const records = readEts('pages/RecordsPage.ets');
  assert.ok(skeleton.includes('.height(this.rowHeight)'));
  assert.ok(skeleton.includes('Rect()'));
  assert.ok(records.includes('SkeletonList({ rows: 5, rowHeight: 72 })'));
});

test('EXP-UI-20 3D 翻面：透视 1200、背面预旋转、阴影跟随', () => {
  const craft = readEts('pages/CraftBenchPage.ets');
  assert.ok(craft.includes('perspective: 1200'));
  assert.ok(craft.includes('this.flipAngle = this.flipAngle >= 90 ? 0 : 180'));
  assert.ok(craft.includes('.rotate({ y: 1, angle: 180 })'));
  assert.ok(craft.includes('this.flipAngle >= 90'));
  assert.ok(craft.includes('.shadow({'));
});

test('EXP-UI-21 汉堡变形：三条线 280ms 顺势成叉', () => {
  const hamburger = readEts('components/HamburgerButton.ets');
  assert.ok(hamburger.includes('this.topAngle = open ? 45 : 0'));
  assert.ok(hamburger.includes('this.bottomAngle = open ? -45 : 0'));
  assert.ok(hamburger.includes('duration: 280'));
  assert.ok(hamburger.includes('this.middleOpacity = open ? 0 : 1'));
});

test('EXP-UI-22 堆叠卡片：下一张露边、顶层可滑动、后续补位', () => {
  const season = readEts('pages/SeasonPage.ets');
  assert.ok(season.includes('this.relativeBounty(index) * 8'));
  assert.ok(season.includes('.opacity(this.relativeBounty(index) === 0 ? 1 : 0)'));
  assert.ok(season.includes('.zIndex(10 - this.relativeBounty(index))'));
  assert.ok(season.includes('PanDirection.Horizontal'));
  assert.ok(season.includes('SwipeDirection.Horizontal'));
  assert.ok(season.includes('this.bountyIndex = (this.bountyIndex + 1) % this.bounties.bounties.length'));
});

test('EXP-UI-23 分段抽屉：先 45%，上拉 88%，下拉回半屏', () => {
  const map = readEts('pages/MapPage.ets');
  assert.ok(map.includes("this.sheetExpanded ? '88%' : '45%'"));
  assert.ok(map.includes('PanDirection.Vertical'));
  assert.ok(map.includes('this.sheetExpanded = true'));
  assert.ok(map.includes('this.sheetExpanded = false'));
  assert.ok(map.includes('closeSheet()'));
});

test('EXP-UI-24 页面与通用组件不再写死 2.0 语义色', () => {
  const forbidden = [
    'Palette.WHITE', 'Palette.INK', 'Palette.INK_SECONDARY',
    'Palette.PENDING', 'Palette.RUN', 'Palette.RIDE', 'Palette.DANGER'
  ];
  for (const page of [
    'MapPage.ets', 'RecordsPage.ets', 'MinePage.ets', 'SettingsPage.ets',
    'SeasonPage.ets', 'SettlementPage.ets', 'LeaderboardPage.ets',
    'FeedbackPage.ets', 'FeedbackDetailPage.ets', 'FeedbackHistoryPage.ets',
    'LoginPage.ets', 'OnboardingPage.ets', 'RecordsPage.ets', 'RecordDetailPage.ets'
  ]) {
    const source = readEts(`pages/${page}`);
    for (const color of forbidden) {
      assert.ok(!source.includes(color), `${page} 仍写死 ${color}`);
    }
  }
  for (const component of ['PrimaryButton.ets', 'TerritorySheet.ets', 'FeedbackLabels.ets']) {
    const source = component === 'FeedbackLabels.ets'
      ? readEts('common/FeedbackLabels.ets')
      : readEts(`components/${component}`);
    for (const color of forbidden) {
      assert.ok(!source.includes(color), `${component} 仍写死 ${color}`);
    }
  }
});

test('EXP-UI-26 字号只走刻度，页面不再写死数字', () => {
  const theme = readEts('common/Theme.ets');
  const steps = ['MICRO: number = 11', 'CAPTION: number = 12', 'SMALL: number = 14', 'BODY: number = 16',
    'TITLE: number = 18', 'HEADLINE: number = 22', 'DISPLAY: number = 28', 'HERO: number = 40'];
  for (const step of steps) {
    assert.ok(theme.includes(step), `字号刻度缺 ${step}`);
  }

  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ets') && /\.fontSize\(\d+\)/.test(fs.readFileSync(full, 'utf8'))) {
        offenders.push(path.relative(ETS_DIR, full));
      }
    }
  };
  walk(ETS_DIR);
  assert.deepEqual(offenders, [], '页面与组件不应再写死字号：' + offenders.join('、'));
  assert.ok(!readEts('pages/MapPage.ets').includes('fontSize(10)'), '10 号字已并入 MICRO');
});
