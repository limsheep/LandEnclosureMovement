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
const { Palette, Space, FontSize, Metrics, MapStyle } = await importCommon('Theme');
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
  assert.equal(Metrics.PRIMARY_BUTTON_HEIGHT, 48);
  assert.equal(Metrics.PRIMARY_BUTTON_RADIUS, 24);
  assert.equal(Metrics.START_BUTTON, 64);
  assert.equal(Metrics.TOUCH_MIN, 40);
  assert.equal(Metrics.SHEET_RADIUS, 20);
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
