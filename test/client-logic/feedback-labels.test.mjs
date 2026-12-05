/**
 * 体验逻辑 · 反馈文案与版本号（2.0 / 1.1+）
 *
 * 对应用例：CL-FBL-01 ~ CL-FBL-05、CL-VER-01。
 * 直接执行 common/FeedbackLabels.ets 与 common/Version.ets。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTypeScriptRuntime, importCommon } from '../lib/client-logic.mjs';

assertTypeScriptRuntime();
const { FeedbackLabels } = await importCommon('FeedbackLabels');
const { AppVersion } = await importCommon('Version');
const { ThemeLibrary, Themes } = await importCommon('Theme');

test('CL-FBL-01 反馈状态文案：待处理 / 处理中 / 已解决 / 已关闭', () => {
  assert.equal(FeedbackLabels.status('new'), '待处理');
  assert.equal(FeedbackLabels.status('in_progress'), '处理中');
  assert.equal(FeedbackLabels.status('resolved'), '已解决');
  assert.equal(FeedbackLabels.status('closed'), '已关闭');
  assert.equal(FeedbackLabels.status('unknown'), '待处理');
  assert.equal(FeedbackLabels.status(''), '待处理');
});

test('CL-FBL-02 反馈状态颜色：处理中主题色、已解决骑行绿、已关闭次级', () => {
  const tokens = ThemeLibrary.get(Themes.GLASS, false);
  assert.equal(FeedbackLabels.statusColor('new', tokens), tokens.run);
  assert.equal(FeedbackLabels.statusColor('in_progress', tokens), tokens.accent);
  assert.equal(FeedbackLabels.statusColor('resolved', tokens), tokens.ride);
  assert.equal(FeedbackLabels.statusColor('closed', tokens), tokens.textSecondary);
  assert.equal(FeedbackLabels.statusColor('unknown', tokens), tokens.run);
});

test('CL-FBL-03 反馈类型：问题 / 建议', () => {
  assert.equal(FeedbackLabels.type('issue'), '问题');
  assert.equal(FeedbackLabels.type('suggestion'), '建议');
  assert.equal(FeedbackLabels.type(''), '问题');
  assert.equal(FeedbackLabels.type('other'), '问题');
});

test('CL-FBL-04 反馈分类覆盖客户端全部分类', () => {
  const expected = {
    login: '登录',
    location: '定位',
    map: '地图',
    settlement: '结算',
    record: '记录',
    performance: '性能',
    account: '账号',
    other: '其他'
  };
  for (const [key, label] of Object.entries(expected)) {
    assert.equal(FeedbackLabels.category(key), label, key);
  }
  assert.equal(FeedbackLabels.category('unknown'), '其他');
});

test('CL-FBL-05 反馈时间：ISO 截到分钟，短字符串原样返回', () => {
  assert.equal(FeedbackLabels.time('2026-12-03T15:04:47.000Z'), '2026-12-03 15:04');
  assert.equal(FeedbackLabels.time('2026-12-03T15:04'), '2026-12-03 15:04');
  assert.equal(FeedbackLabels.time('12-03'), '12-03');
  assert.equal(FeedbackLabels.time(''), '');
});

test('CL-VER-01 客户端版本号格式与 versionCode 计算规则', () => {
  assert.match(AppVersion.NAME, /^\d+\.\d+\.\d+$/);
  const [major, minor, patch] = AppVersion.NAME.split('.').map(Number);
  assert.equal(AppVersion.CODE, major * 1000000 + minor * 1000 + patch);
  assert.ok(Number.isInteger(AppVersion.BUILD) && AppVersion.BUILD > 0);
  assert.ok(Date.parse(AppVersion.UPDATED_AT) > 0);
});
