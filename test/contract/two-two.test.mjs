/**
 * 源码契约 · 2.2 精工地基
 *
 * 对应用例：EXP-DS-01 ~ EXP-DS-05。
 * 只守结构：token 单一来源、唯一文字入口、唯一图标入口、
 * 底部导航与返回触控区；视觉行为由截图与真机清单覆盖。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readEts, listEtsFiles } from '../lib/source.mjs';
import { ROOT } from '../lib/paths.mjs';
import { matrix } from '../visual/matrix.mjs';

const TOKEN_FILE = path.join(ROOT, 'design', 'tokens', '2.2.json');

function tokens() {
  return JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
}

test('EXP-DS-01 设计 token 单一来源与生成文件同步', () => {
  const source = tokens();
  const generated = readEts('common/DesignTokens.ets');
  assert.ok(generated.includes('GENERATED FILE. DO NOT EDIT.'));
  assert.ok(generated.includes('design/tokens/2.2.json'));
  for (const spec of source.typography) {
    const role = spec.role;
    const constant = role.replace(/[A-Z]/g, (m) => '_' + m).toUpperCase();
    const line = `new TypeSpec(${spec.size}, ${spec.lineHeight}, ${spec.weight}, ${spec.tracking})`;
    assert.ok(generated.includes(`static readonly ${constant}: TypeSpec = ${line}`), `字阶未同步：${role}`);
  }
  for (const [key, value] of Object.entries(source.spacing)) {
    assert.ok(generated.includes(`static readonly ${key.toUpperCase()}: number = ${value}`), `间距未同步：${key}`);
  }
  assert.equal(source.layout.bottomNavHeight, 64);
  assert.equal(source.layout.startButton, 64);
  assert.equal(source.layout.pageMargin, 20);
});

test('EXP-DS-02 唯一文字入口 AppText 覆盖 8 档字阶', () => {
  const text = readEts('components/AppText.ets');
  assert.ok(text.includes('TypeScale.of(this.role)'));
  assert.ok(text.includes('.lineHeight(this.spec().lineHeight)'));
  assert.ok(text.includes('.letterSpacing(this.spec().tracking)'));
  assert.ok(!text.includes('new TypeSpec'), 'AppText 不得自己定义字号');
  const roles = ['display', 'h1', 'h2', 'h3', 'body', 'bodySmall', 'caption', 'micro'];
  for (const role of roles) {
    assert.ok(readEts('common/DesignTokens.ets').includes(`role === '${role}'`), `缺少字阶分支：${role}`);
  }
});

test('EXP-DS-03 唯一图标入口 AppIcon 覆盖 16 个名字且无文字图标', () => {
  const icon = readEts('components/AppIcon.ets');
  const names = tokens().icons.names;
  assert.equal(names.length, 16);
  for (const name of names) {
    assert.ok(icon.includes(`'${name}'`), `图标缺少：${name}`);
  }
  assert.ok(icon.includes('Icon22.STROKE'));
  assert.ok(icon.includes('.strokeLineCap(LineCapStyle.Round)'));
  for (const file of listEtsFiles('pages')) {
    const source = readEts(file);
    for (const glyph of ["Text('‹')", "Text('›')", "Text('≡')", "Text('◉')", "Text('◎')"]) {
      assert.ok(!source.includes(glyph), `${file} 仍用字符当图标：${glyph}`);
    }
  }
});

test('EXP-DS-04 底部导航使用图标组件与 64 高', () => {
  const home = readEts('pages/HomePage.ets');
  assert.ok(home.includes('AppIcon({'));
  assert.ok(home.includes("tabBuilder(0, '地图', 'map')"));
  assert.ok(home.includes("tabBuilder(1, '记录', 'records')"));
  assert.ok(home.includes("tabBuilder(2, '我的', 'profile')"));
  assert.ok(home.includes('barHeight(Layout22.BOTTOM_NAV_HEIGHT)'));
  assert.ok(!home.includes("'◎'"));
});

test('EXP-DS-05 统一返回 44 触控区并回到上一页', () => {
  const back = readEts('components/BackButton.ets');
  assert.ok(back.includes('AppIcon({ name: \'back\''));
  assert.ok(back.includes('.width(44)'));
  assert.ok(back.includes('.height(44)'));
  assert.ok(back.includes('Nav.pop()'));
  assert.ok(back.includes("accessibilityText('返回')"));
});

test('EXP-DS-06 六个 P0 页头使用 AppText，页面无字符图标', () => {
  for (const file of ['pages/MapPage.ets', 'pages/RecordsPage.ets', 'pages/MinePage.ets',
    'pages/SeasonPage.ets', 'pages/SettingsPage.ets']) {
    const page = readEts(file);
    assert.ok(page.includes('AppText({'), `${file} 页头未使用 AppText`);
    assert.ok(page.includes("role: 'h2'"), `${file} 页头未使用 H2 字阶`);
  }
  const workout = readEts('pages/WorkoutPage.ets');
  assert.ok(workout.includes("AppIcon({ name: 'back'"), '运动中返回未使用图标');
  for (const file of listEtsFiles('pages')) {
    const source = readEts(file);
    for (const glyph of ['‹', '›', '≡', '◉', '◎']) {
      assert.ok(!source.includes(glyph), `${file} 仍含字符图标：${glyph}`);
    }
  }
});

test('EXP-DS-07 动效统一入口：按压/开关/温和曲线与错峰/退出比', () => {
  const engine = readEts('common/MotionEngine.ets');
  assert.ok(engine.includes('springMotion(Motion22.PRESS_RESPONSE, Motion22.PRESS_DAMPING)'));
  assert.ok(engine.includes('springMotion(Motion22.TOGGLE_RESPONSE, Motion22.TOGGLE_DAMPING)'));
  assert.ok(engine.includes('springMotion(Motion22.GENTLE_RESPONSE, Motion22.GENTLE_DAMPING)'));
  assert.ok(engine.includes('Motion22.STAGGER'));
  assert.ok(engine.includes('Motion22.EXIT_RATIO'));
  const button = readEts('components/PrimaryButton.ets');
  assert.ok(button.includes('MotionEngine.pressCurve()'));
  const toggle = readEts('components/ElasticSwitch.ets');
  assert.ok(toggle.includes('MotionEngine.toggleCurve()'));
});

test('EXP-DS-08 运动主数字用 Display 40 + 等宽数字，结算净得 40', () => {
  const workout = readEts('pages/WorkoutPage.ets');
  assert.ok(workout.includes("role: 'display'"));
  assert.ok(workout.includes('tabular: true'));
  assert.ok(workout.includes(".height(56)"));
  const settlement = readEts('pages/SettlementPage.ets');
  assert.ok(settlement.includes('fontSize: 40'));
  assert.ok(settlement.includes("role: 'h2'"));
});

test('EXP-DS-09 200% 字号不裁字：列表行与主按钮用 minHeight 而非固定高度', () => {
  const settings = readEts('pages/SettingsPage.ets');
  assert.ok(settings.includes('.constraintSize({ minHeight: 52 })'));
  assert.ok(settings.includes('top: 8, bottom: 8'));
  const mine = readEts('pages/MinePage.ets');
  assert.ok(mine.includes('.constraintSize({ minHeight: 56 })'), '入口行用 minHeight，可随字号增高');
  const button = readEts('components/PrimaryButton.ets');
  assert.ok(button.includes('.constraintSize({ minHeight: this.tokens().buttonHeight })'));
  assert.ok(button.includes('top: 6, bottom: 6'));
});

test('EXP-DS-10 领地名片：字阶/图标/面积层级统一，无旧 26/32 字号', () => {
  const sheet = readEts('components/TerritorySheet.ets');
  assert.ok(sheet.includes("from './AppText'"));
  assert.ok(sheet.includes("from './AppIcon'"));
  assert.ok(sheet.includes("name: 'close'"));
  assert.ok(sheet.includes("role: 'h1'"));
  assert.ok(sheet.includes('surfaceSunken'));
  assert.ok(sheet.includes('tabular: true'));
  assert.ok(!sheet.includes('.fontSize(26)'));
  assert.ok(!sheet.includes('.fontSize(32)'));
});

test('EXP-DS-11 减少动效：主按钮不再做按压缩放', () => {
  const button = readEts('components/PrimaryButton.ets');
  assert.ok(button.includes('ThemeService.reduceMotion()'));
  assert.ok(button.includes('ThemeService.duration(Motion22.INSTANT)'));
  assert.ok(button.includes('this.pressScale = 1.0'));
});

test('EXP-DS-12 视觉夹具：结算页样例可渲染且不写账本', () => {
  const fixture = readEts('pages/VisualFixturePage.ets');
  const settlement = readEts('pages/SettlementPage.ets');
  assert.ok(fixture.includes("fixture === 'settlement'"));
  assert.ok(fixture.includes('SettlementPage({ preview: true })'));
  assert.ok(settlement.includes('@Prop preview: boolean'));
  assert.ok(settlement.includes('this.applyPreview()'));
  assert.ok(settlement.includes('this.finishSeal(this.netGainM2)'));
});

test('EXP-VIS-01 视觉矩阵：12 页 × 3 主题 × 2 明暗 = 72，命名唯一', () => {
  const entries = matrix();
  assert.equal(entries.length, 72);
  assert.equal(new Set(entries.map((entry) => entry.name)).size, 72);
  for (const page of ['map', 'workout', 'settlement', 'records', 'season', 'mine',
    'settings', 'leaderboard', 'passport', 'territory', 'login', 'onboarding']) {
    assert.equal(entries.filter((entry) => entry.page === page).length, 6, `${page} 缺少 6 张`);
  }
});

test('EXP-VIS-02 基线工具有抓取、清单与缺失检查', () => {
  const capture = fs.readFileSync(path.join(ROOT, 'test', 'visual', 'capture.mjs'), 'utf8');
  const check = fs.readFileSync(path.join(ROOT, 'test', 'visual', 'check.mjs'), 'utf8');
  assert.ok(capture.includes('snapshot_display'));
  assert.ok(capture.includes('--list'));
  assert.ok(capture.includes('matrix()'));
  assert.ok(check.includes('--require-all'));
  assert.ok(check.includes('72'));
});

test('EXP-MAP-14 深色地图降级：压暗瓦片、不拦截手势', () => {
  const map = readEts('components/MapCanvas.ets');
  assert.ok(map.includes('if (ThemeService.isDark())'));
  assert.ok(map.includes("backgroundColor('#66000000')"));
  assert.ok(map.includes('.hitTestBehavior(HitTestMode.None)'));
});

test('EXP-MAP-15 镜头动画使用 480ms 统一时长，可被手势打断', () => {
  const map = readEts('components/MapCanvas.ets');
  assert.ok(map.includes('import { Motion22 }'));
  assert.ok(map.includes('animateCamera(update, Motion22.SLOWER)'));
  assert.ok(map.includes('animateCamera(map.newCameraPosition(position), Motion22.BASE)'));
  assert.ok(map.includes('onUserDrag'));
});

test('EXP-MAP-16 标签避让：自己的优先，按投影矩形去重，越界不画', () => {
  const map = readEts('components/MapCanvas.ets');
  assert.ok(map.includes('class LabelCandidate'));
  assert.ok(map.includes('candidates.sort'));
  assert.ok(map.includes('this.reserveLabel(candidate.latitude, candidate.longitude, candidate.text)'));
  assert.ok(map.includes('getProjection()'));
  assert.ok(map.includes('toScreenLocation'));
  assert.ok(map.includes('this.labelRects'));
  assert.ok(map.includes('right > this.widthPx - 4'));
});
