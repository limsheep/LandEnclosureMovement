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
