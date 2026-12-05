/**
 * 源码契约 · 2.1 主题与 12 项手感
 *
 * 对应用例：EXP-UI-01 ~ EXP-UI-11。
 * 只验证「产品结构不允许被无意改掉」：主题入口、12 项宿主、迁移键、
 * 校准台与玻璃纪律；行为由 client-logic 与真机清单覆盖。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readEts } from '../lib/source.mjs';

test('EXP-UI-01 外观设置：三主题、透明度、动效、标签数量、恢复默认', () => {
  const page = readEts('pages/SettingsPage.ets');
  for (const text of [
    "sectionTitle('外观')",
    'ThemeService.options',
    'themeCard(option: ThemeOption)',
    'previewCard()',
    "'降低透明度'",
    "'减少动效'",
    "'地图标签数量'",
    "'恢复默认外观'",
    'ThemeService.setTheme',
    'ThemeService.reset'
  ]) {
    assert.ok(page.includes(text), `设置页缺少：${text}`);
  }
  assert.ok(page.includes('ElasticSwitch'));
  assert.ok(page.includes('LiquidSlider'));
  assert.ok(page.includes('DrawCheck'));
});

test('EXP-UI-02 12 项手感各有组件与真实宿主', () => {
  const button = readEts('components/PrimaryButton.ets');
  assert.ok(button.includes('pressScale'));
  assert.ok(button.includes('TouchType.Down'));
  assert.ok(button.includes('springMotion'));

  const toggle = readEts('components/ElasticSwitch.ets');
  assert.ok(toggle.includes('stretch'));
  assert.ok(toggle.includes('progress'));

  const check = readEts('components/DrawCheck.ets');
  assert.ok(check.includes('strokeDashOffset'));

  const segmented = readEts('components/SportSegmented.ets');
  assert.ok(segmented.includes('rippleProgress'));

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

  const settings = readEts('pages/SettingsPage.ets');
  assert.ok(settings.includes('flipAngle'));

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

test('EXP-UI-05 质感校准台：12 项、内部入口、可重放', () => {
  const page = readEts('pages/CraftBenchPage.ets');
  for (const title of [
    '按压回弹', '弹性开关', '绘制勾选', '跟手波纹', '点赞级落印', '液态滑块',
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
