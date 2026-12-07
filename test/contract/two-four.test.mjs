/**
 * 源码契约 · 2.4 印章护照排版
 *
 * 对应用例：EXP-PASSPORT-01、EXP-PASSPORT-02。
 * 只守结构：印章格里的文字必须居中（AppText 要拿到宽度才生效）、
 * 网格间距与配色走 token。视觉效果由真机截图覆盖。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readEts } from '../lib/source.mjs';

const TEXT = readEts('components/AppText.ets');
const PASSPORT = readEts('pages/PassportPage.ets');
const WORKOUT = readEts('pages/WorkoutPage.ets');

test('EXP-PASSPORT-01 印章格文字居中：AppText 支持传入宽度，护照两行文字都用满格宽', () => {
  assert.ok(TEXT.includes("@Prop textWidth: string = '';"), 'AppText 要有 textWidth 入参');
  assert.ok(TEXT.includes('.width(this.textWidth)'), '传了宽度就落到内层 Text 上');
  const cell = PASSPORT.split('stampCell(stamp: StampItem)')[1].split('build()')[0];
  assert.ok(cell.includes("textWidth: '100%'"), '印章名与状态两行都要撑满格子才能居中');
  assert.ok(cell.includes('textAlignValue: TextAlign.Center'), '印章文字按居中排版');
  assert.equal(cell.split("textWidth: '100%'").length - 1, 2, '印章名与状态两行各传一次宽度');
  assert.ok(!/\.width\('100%'\)\s*\n\s*\.width\('100%'\)/.test(cell), '外层不再叠 width');
  assert.ok(cell.includes('.textAlign(TextAlign.Center)') && cell.includes('.width(38)'),
    '印章里的单字要落在 38 的内圈里居中');
});

test('EXP-PASSPORT-02 印章网格：四列等宽、行间距大于列间距，颜色走当前主题 token', () => {
  assert.ok(PASSPORT.includes("columnsTemplate('1fr 1fr 1fr 1fr')"), '四列等宽');
  assert.ok(PASSPORT.includes('.rowsGap(12)') && PASSPORT.includes('.columnsGap(4)'), '行距大于列距，格子不挤在一起');
  const cell = PASSPORT.split('stampCell(stamp: StampItem)')[1].split('build()')[0];
  assert.ok(cell.includes('this.tokens().accent') && !cell.includes('ThemeService.tokens().accent'),
    '印章颜色取当前主题 token，不再直接问 ThemeService');
});

test('EXP-WORKOUT-07 运动中计时、距离与配速各自在栏内居中', () => {
  const panel = WORKOUT.split('infoPanel()')[1].split('Row({ space: Space.M })')[0];
  const clock = panel.split("role: 'display'")[1];
  assert.ok(clock.includes("textWidth: '100%'"), '计时数字要拿到整行宽度才能居中');
  const distance = panel.split("Format.distance(this.snap.distanceM)")[1].split('Format.distance')[0];
  assert.ok(distance.includes("textWidth: '100%'"), '距离在自己的半栏里居中');
  const pace = panel.split('this.paceText()')[1].split('this.paceText')[0];
  assert.ok(pace.includes("textWidth: '100%'"), '配速在自己的半栏里居中');
  assert.equal((panel.match(/textWidth: '100%'/g) ?? []).length, 4, '计时、距离、配速与预计面积四处各传一次宽度');
});
