/**
 * 体验逻辑 · 视觉 token 与深色模式
 *
 * 对应用例：CL-THEME-01 ~ CL-THEME-05。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assertTypeScriptRuntime, importCommon } from '../lib/client-logic.mjs';
import { RESOURCES_DIR } from '../lib/paths.mjs';

assertTypeScriptRuntime();
const { Palette, Space, FontSize, Metrics, MapStyle, ThemeLibrary, ThemeTokens, Themes } = await importCommon('Theme');
const { Sport } = await importCommon('Types');

function readColors(file) {
  const json = JSON.parse(fs.readFileSync(path.join(RESOURCES_DIR, file), 'utf8'));
  const map = {};
  for (const item of json.color) {
    map[item.name] = item.value;
  }
  return map;
}

test('CL-THEME-01 颜色 token 与 UX 第 3 节一致', () => {
  assert.equal(Palette.RUN, '#E23D2B');
  assert.equal(Palette.RIDE, '#1E8C4A');
  assert.equal(Palette.WALK, '#E09A12');
  assert.equal(Palette.DANGER, '#B42318');
  assert.equal(Palette.PENDING, '#8A6A2F');
  assert.equal(Palette.PAPER, '#F4F1EA');
  assert.equal(Palette.INK, '#17211B');
  assert.equal(Palette.INK_SECONDARY, '#5E6A62');
  assert.equal(Palette.LINE, '#E4DDD2');
});

test('CL-THEME-02 层色与层上文字：步行用墨色保证对比度', () => {
  assert.equal(Palette.layer(Sport.Run), '#E23D2B');
  assert.equal(Palette.layer(Sport.Ride), '#1E8C4A');
  assert.equal(Palette.layer(Sport.Walk), '#E09A12');
  assert.equal(Palette.onLayer(Sport.Run), '#FFFFFF');
  assert.equal(Palette.onLayer(Sport.Ride), '#FFFFFF');
  assert.equal(Palette.onLayer(Sport.Walk), '#17211B');
  assert.equal(Palette.argb('#E23D2B', 0.32), 0x52E23D2B);
  assert.equal(Palette.rgba('#17211B', 0.4), '#6617211b');
});

test('CL-THEME-03 间距与控件尺寸符合 UX 3.3', () => {
  assert.deepEqual(
    [Space.XS, Space.S, Space.M, Space.L, Space.XL, Space.PAGE],
    [4, 8, 12, 16, 24, 16]
  );
  assert.deepEqual(
    [FontSize.HERO, FontSize.TITLE, FontSize.BODY, FontSize.AUX, FontSize.LABEL],
    [32, 20, 16, 13, 12]
  );
  assert.equal(Metrics.PRIMARY_BUTTON_HEIGHT, 52);
  assert.equal(Metrics.PRIMARY_BUTTON_RADIUS, 26);
  assert.equal(Metrics.START_BUTTON, 64);
  assert.equal(Metrics.TOUCH_MIN, 44);
  assert.equal(Metrics.SHEET_RADIUS, 28);
  assert.equal(Metrics.INFO_PANEL_HEIGHT, 196);
});

test('CL-THEME-04 地图样式：自己/他人领地填充与描边', () => {
  assert.equal(MapStyle.ownFillAlpha(), 0.32);
  assert.equal(MapStyle.otherFillAlpha(), 0.16);
  assert.equal(MapStyle.ownStrokeAlpha(), 1.0);
  assert.equal(MapStyle.otherStrokeAlpha(), 0.7);
  assert.equal(MapStyle.strokeWidthOwn(), 3);
  assert.equal(MapStyle.strokeWidthOther(), 1.5);
});

test('CL-THEME-05 深色模式资源：背景更深、文字反色、层色不变', () => {
  const light = readColors(path.join('base', 'element', 'color.json'));
  const dark = readColors(path.join('dark', 'element', 'color.json'));

  assert.equal(light.paper, '#F4F1EA');
  assert.equal(dark.paper, '#121614');
  assert.equal(dark.ink, '#F4F1EA');
  assert.equal(dark.line, '#2A322D');
  assert.equal(dark.sheet, '#1A211D');

  for (const key of ['run', 'ride', 'walk', 'danger', 'pending']) {
    assert.equal(dark[key], light[key], `${key} 在深色模式下应保持不变`);
  }
  for (const key of ['paper', 'ink', 'line', 'sheet']) {
    assert.ok(dark[key], `深色模式缺少 ${key}`);
    assert.ok(light[key], `浅色模式缺少 ${key}`);
  }
});

test('CL-THEME-06 三主题 token 完整：ID/材质/表面/文字/层色', () => {
  for (const id of [Themes.SYSTEM, Themes.GLASS, Themes.CLAY]) {
    const light = ThemeLibrary.get(id, false);
    const dark = ThemeLibrary.get(id, true);
    assert.equal(light.id, id);
    assert.equal(dark.id, id);
    assert.equal(light.dark, false);
    assert.equal(dark.dark, true);
    for (const token of [
      light.canvas, light.surface, light.text, light.textSecondary,
      light.line, light.accent, light.run, light.ride, light.walk,
      light.glassThin, light.glassRegular, light.glassThick
    ]) {
      assert.ok(token.length > 0, `${id} 缺少 token`);
    }
  }
});

test('CL-THEME-07 液态玻璃是默认主题，且三主题材质不同', () => {
  assert.equal(ThemeLibrary.get(Themes.GLASS, false).material, 'glass');
  assert.equal(ThemeLibrary.get(Themes.SYSTEM, false).material, 'system');
  assert.equal(ThemeLibrary.get(Themes.CLAY, false).material, 'clay');
  const glass = ThemeLibrary.get(Themes.GLASS, false);
  const clay = ThemeLibrary.get(Themes.CLAY, false);
  assert.notEqual(glass.canvas, clay.canvas);
  assert.notEqual(glass.cardRadius, clay.cardRadius);
  assert.equal(glass.isGlass(), true);
  assert.equal(clay.isClay(), true);
});

test('CL-THEME-08 深色层色与层上文字：深色统一深墨字', () => {
  for (const id of [Themes.SYSTEM, Themes.GLASS, Themes.CLAY]) {
    const dark = ThemeLibrary.get(id, true);
    assert.equal(dark.onRun, dark.onWalk);
    assert.ok(dark.text.length > 0);
    assert.notEqual(dark.canvas, dark.text);
  }
  const glass = ThemeLibrary.get(Themes.GLASS, true);
  assert.equal(glass.onRun, '#0B1210');
  assert.equal(glass.glassThin.length, 9);
});

test('CL-THEME-09 主题动效性格：系统克制、玻璃标准、黏土更软', () => {
  const system = ThemeLibrary.get(Themes.SYSTEM, false);
  const glass = ThemeLibrary.get(Themes.GLASS, false);
  const clay = ThemeLibrary.get(Themes.CLAY, false);
  assert.ok(system.motionScale < glass.motionScale);
  assert.ok(clay.motionScale > glass.motionScale);
  assert.ok(system.overshoot < glass.overshoot);
  assert.ok(clay.overshoot > glass.overshoot);
});

test('CL-THEME-10 未知主题回退到液态玻璃', () => {
  const fallback = ThemeLibrary.get('unknown-theme', false);
  assert.equal(fallback.id, Themes.GLASS);
  assert.equal(fallback.name, '液态玻璃');
  assert.ok(fallback instanceof ThemeTokens);
});

function luminance(hex) {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
    .map((channel) => channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground, background) {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function allThemes() {
  const list = [];
  for (const id of [Themes.SYSTEM, Themes.GLASS, Themes.CLAY]) {
    for (const dark of [false, true]) {
      list.push(ThemeLibrary.get(id, dark));
    }
  }
  return list;
}

test('CL-THEME-11 高端质感对比度：正文 7:1、次级 4.5:1、三级 3:1', () => {
  for (const theme of allThemes()) {
    const label = `${theme.id}/${theme.dark ? 'dark' : 'light'}`;
    assert.ok(contrast(theme.text, theme.canvas) >= 7, `${label} 正文对比度不足`);
    assert.ok(contrast(theme.textSecondary, theme.canvas) >= 4.5, `${label} 次级文字对比度不足`);
    assert.ok(contrast(theme.textTertiary, theme.canvas) >= 3, `${label} 三级文字对比度不足`);
  }
});

test('CL-THEME-12 高端质感对比度：主题色与强调文字', () => {
  for (const theme of allThemes()) {
    const label = `${theme.id}/${theme.dark ? 'dark' : 'light'}`;
    assert.ok(contrast(theme.accent, theme.canvas) >= 3, `${label} 主题色对比度不足`);
    assert.ok(contrast(theme.accentText, theme.canvas) >= 4.5, `${label} 强调文字对比度不足`);
  }
});

test('CL-THEME-13 层色与层上文字：六套主题均达到 4.5:1', () => {
  const sports = [
    [Sport.Run, 'run', 'onRun'],
    [Sport.Ride, 'ride', 'onRide'],
    [Sport.Walk, 'walk', 'onWalk']
  ];
  for (const theme of allThemes()) {
    for (const [sport, fill, on] of sports) {
      const label = `${theme.id}/${theme.dark ? 'dark' : 'light'}/${sport}`;
      assert.ok(contrast(theme[fill], theme[on]) >= 4.5, `${label} 层上文字对比度不足`);
      assert.ok(theme.layer(sport).length > 0, `${label} 缺少层色`);
      assert.ok(theme.onLayer(sport).length > 0, `${label} 缺少层上文字`);
    }
  }
});

test('CL-THEME-14 表面层级：画布、卡片、浮层三档可区分', () => {
  for (const theme of allThemes()) {
    assert.notEqual(theme.canvas, theme.surface);
    assert.notEqual(theme.surface, theme.surfaceRaised);
    assert.notEqual(theme.canvas, theme.surfaceSunken);
    assert.ok(theme.surface.length > 0);
    assert.ok(theme.overlay.length > 0);
  }
});

test('CL-THEME-15 材质个性：圆角、阴影、描边随主题变化', () => {
  const system = ThemeLibrary.get(Themes.SYSTEM, false);
  const glass = ThemeLibrary.get(Themes.GLASS, false);
  const clay = ThemeLibrary.get(Themes.CLAY, false);
  assert.ok(system.cardRadius < clay.cardRadius);
  assert.ok(system.shadowRadius < clay.shadowRadius);
  assert.ok(glass.shadowRadius >= 20);
  assert.ok(glass.iconStroke < clay.iconStroke);
  assert.notEqual(system.material, glass.material);
  assert.notEqual(glass.material, clay.material);
});
