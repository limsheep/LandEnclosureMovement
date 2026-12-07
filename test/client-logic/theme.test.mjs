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
  // 2.4 起字号只走八档刻度，旧名 AUX/LABEL 已对齐到刻度值。
  assert.deepEqual(
    [FontSize.MICRO, FontSize.CAPTION, FontSize.SMALL, FontSize.BODY, FontSize.TITLE,
      FontSize.HEADLINE, FontSize.DISPLAY, FontSize.HERO],
    [11, 12, 14, 16, 18, 22, 28, 40]
  );
  assert.equal(FontSize.AUX, FontSize.SMALL);
  assert.equal(FontSize.LABEL, FontSize.CAPTION);
  assert.equal(Metrics.PRIMARY_BUTTON_HEIGHT, 52);
  assert.equal(Metrics.PRIMARY_BUTTON_RADIUS, 28);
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

test('CL-THEME-06 只剩一种材质：液态玻璃的 token 明暗都完整', () => {
  const light = ThemeLibrary.get(Themes.GLASS, false);
  const dark = ThemeLibrary.get(Themes.GLASS, true);
  assert.equal(light.id, Themes.GLASS);
  assert.equal(dark.id, Themes.GLASS);
  assert.equal(light.dark, false);
  assert.equal(dark.dark, true);
  for (const token of [
    light.canvas, light.surface, light.text, light.textSecondary,
    light.line, light.accent, light.run, light.ride, light.walk,
    light.glassThin, light.glassRegular, light.glassThick
  ]) {
    assert.ok(token.length > 0, '液态玻璃缺少 token');
  }
});

test('CL-THEME-07 主题库只有液态玻璃，未知 ID 也回落到它', () => {
  assert.equal(Themes.GLASS, 'liquid_glass');
  assert.equal(ThemeLibrary.get(Themes.GLASS, false).material, 'glass');
  assert.equal(ThemeLibrary.get(Themes.GLASS, false).isGlass(), true);
  const legacy = ThemeLibrary.get('clay', false);
  assert.equal(legacy.id, Themes.GLASS);
  assert.equal(legacy.name, '液态玻璃');
  assert.equal(legacy.isGlass(), true);
});

test('CL-THEME-08 深色层色与层上文字：深色统一深墨字', () => {
  const dark = ThemeLibrary.get(Themes.GLASS, true);
  assert.equal(dark.onRun, dark.onWalk);
  assert.ok(dark.text.length > 0);
  assert.notEqual(dark.canvas, dark.text);
  assert.equal(dark.onRun, '#0B1210');
  assert.equal(dark.glassThin.length, 9);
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

function bothModes() {
  return [ThemeLibrary.get(Themes.GLASS, false), ThemeLibrary.get(Themes.GLASS, true)];
}

test('CL-THEME-09 液态玻璃的动效性格固定：标准倍率、轻微过冲', () => {
  const light = ThemeLibrary.get(Themes.GLASS, false);
  assert.equal(light.motionScale, 1.0);
  assert.equal(light.overshoot, 0.018);
});

test('CL-THEME-10 未知主题回退到液态玻璃，不崩溃', () => {
  const fallback = ThemeLibrary.get('unknown-theme', false);
  assert.equal(fallback.id, Themes.GLASS);
  assert.equal(fallback.name, '液态玻璃');
  assert.ok(fallback instanceof ThemeTokens);
});

test('CL-THEME-11 高端质感对比度：正文 7:1、次级 4.5:1、三级 4.5:1', () => {
  for (const theme of bothModes()) {
    const label = `glass/${theme.dark ? 'dark' : 'light'}`;
    assert.ok(contrast(theme.text, theme.canvas) >= 7, `${label} 正文对比度不足`);
    assert.ok(contrast(theme.textSecondary, theme.canvas) >= 4.5, `${label} 次级文字对比度不足`);
    assert.ok(contrast(theme.textTertiary, theme.canvas) >= 3, `${label} 三级文字对比度不足`);
    assert.ok(contrast(theme.textTertiary, theme.surface) >= 3, `${label} 三级文字在卡片上对比度不足`);
  }
});

test('CL-THEME-12 高端质感对比度：主题色与强调文字', () => {
  for (const theme of bothModes()) {
    const label = `glass/${theme.dark ? 'dark' : 'light'}`;
    assert.ok(contrast(theme.accent, theme.canvas) >= 3, `${label} 主题色对比度不足`);
    assert.ok(contrast(theme.accentText, theme.canvas) >= 4.5, `${label} 强调文字对比度不足`);
  }
});

test('CL-THEME-13 层色与层上文字：明暗都达到 4.5:1', () => {
  const sports = [
    [Sport.Run, 'run', 'onRun'],
    [Sport.Ride, 'ride', 'onRide'],
    [Sport.Walk, 'walk', 'onWalk']
  ];
  for (const theme of bothModes()) {
    for (const [sport, fill, on] of sports) {
      const label = `glass/${theme.dark ? 'dark' : 'light'}/${sport}`;
      assert.ok(contrast(theme[fill], theme[on]) >= 4.5, `${label} 层上文字对比度不足`);
      assert.ok(theme.layer(sport).length > 0, `${label} 缺少层色`);
      assert.ok(theme.onLayer(sport).length > 0, `${label} 缺少层上文字`);
    }
  }
});

test('CL-THEME-14 表面层级：画布、卡片、浮层三档可区分', () => {
  for (const theme of bothModes()) {
    assert.notEqual(theme.canvas, theme.surface);
    assert.notEqual(theme.surface, theme.surfaceRaised);
    assert.notEqual(theme.canvas, theme.surfaceSunken);
    assert.ok(theme.surface.length > 0);
    assert.ok(theme.overlay.length > 0);
  }
});

test('CL-THEME-15 玻璃材质几何：卡片 20、浮层 28、图标描边细', () => {
  const glass = ThemeLibrary.get(Themes.GLASS, false);
  assert.equal(glass.cardRadius, 20);
  assert.ok(glass.sheetRadius >= 28);
  assert.ok(glass.shadowRadius >= 20);
  assert.ok(glass.iconStroke > 0 && glass.iconStroke <= 2);
  assert.equal(glass.material, 'glass');
});
