/**
 * 体验逻辑 · 数字与时间格式化
 *
 * 对应用例：test/cases/CASES.md 的 CL-FMT-01 ~ CL-FMT-15。
 * 直接执行客户端 common/Format.ets，不做字符串级源码断言。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTypeScriptRuntime, importCommon } from '../lib/client-logic.mjs';

assertTypeScriptRuntime();
const { Format } = await importCommon('Format');
const { Sport, TerritoryResult } = await importCommon('Types');

test('CL-FMT-01 面积小于 10000 m² 用整数平方米并带千分位', () => {
  assert.equal(Format.area(0), '0 m²');
  assert.equal(Format.area(8420), '8,420 m²');
  assert.equal(Format.area(9999), '9,999 m²');
  assert.equal(Format.area(999.4), '999 m²');
});

test('CL-FMT-02 面积不小于 10000 m² 用平方千米保留两位', () => {
  assert.equal(Format.area(10000), '0.01 km²');
  assert.equal(Format.area(30000), '0.03 km²');
  assert.equal(Format.area(123456), '0.12 km²');
  assert.equal(Format.area(99999), '0.10 km²');
  assert.equal(Format.area(1234567), '1.23 km²');
});

test('CL-FMT-03 带符号面积：零不带符号，正数加号', () => {
  assert.equal(Format.signedArea(0), '0 m²');
  assert.equal(Format.signedArea(30000), '+0.03 km²');
  assert.equal(Format.signedArea(-4210), '-4,210 m²');
  assert.equal(Format.signedArea(-0.4), '0 m²');
});

test('CL-FMT-04 距离不足 1 km 用米，否则千米两位', () => {
  assert.equal(Format.distance(0), '0 m');
  assert.equal(Format.distance(999), '999 m');
  assert.equal(Format.distance(1000), '1.00 km');
  assert.equal(Format.distance(5200), '5.20 km');
  assert.equal(Format.distance(12345), '12.35 km');
});

test('CL-FMT-05 运动大计时为 HH:MM:SS，超过 99 小时不截断', () => {
  assert.equal(Format.clock(0), '00:00:00');
  assert.equal(Format.clock(59), '00:00:59');
  assert.equal(Format.clock(3728), '01:02:08');
  assert.equal(Format.clock(360000), '100:00:00');
  assert.equal(Format.clock(-5), '00:00:00');
});

test('CL-FMT-06 记录列表时长不足一小时 MM:SS，否则 H:MM:SS', () => {
  assert.equal(Format.durationShort(0), '00:00');
  assert.equal(Format.durationShort(59), '00:59');
  assert.equal(Format.durationShort(3728), '1:02:08');
});

test('CL-FMT-07 配速格式与无效占位', () => {
  assert.equal(Format.pace(372), `6'12"/km`);
  assert.equal(Format.pace(300), `5'00"/km`);
  assert.equal(Format.pace(null), `--'--"/km`);
  assert.equal(Format.pace(0), `--'--"/km`);
  assert.equal(Format.pace(36000), `--'--"/km`);
  assert.equal(Format.pace(Number.NaN), `--'--"/km`);
});

test('CL-FMT-08 骑行速度保留一位小数', () => {
  assert.equal(Format.speed(22.34), '22.3 km/h');
  assert.equal(Format.speed(0), '0.0 km/h');
  assert.equal(Format.speed(null), '0.0 km/h');
  assert.equal(Format.speed(-1), '0.0 km/h');
});

test('CL-FMT-09 由距离与移动时长计算配速', () => {
  assert.equal(Format.paceFrom(5200, 1932), `6'12"/km`);
  assert.equal(Format.paceFrom(0, 100), `--'--"/km`);
  assert.equal(Format.paceFrom(1000, 0), `--'--"/km`);
});

test('CL-FMT-10 由距离与移动时长计算骑行速度', () => {
  assert.equal(Format.speedFrom(20000, 3600), '20.0 km/h');
  assert.equal(Format.speedFrom(0, 3600), '0.0 km/h');
  assert.equal(Format.speedFrom(1000, 0), '0.0 km/h');
});

test('CL-FMT-11 记录时间：今天 / 昨天 / 本月日 / 跨年', () => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7, 5);
  assert.equal(Format.recordTime(today.toISOString()), '今天 07:05');

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 21, 6);
  assert.equal(Format.recordTime(yesterday.toISOString()), '昨天 21:06');

  const tenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 10, 21, 6);
  const tenDaysText = Format.recordTime(tenDaysAgo.toISOString());
  if (tenDaysAgo.getFullYear() === now.getFullYear()) {
    assert.match(tenDaysText, /^\d{2}-\d{2} 21:06$/);
  } else {
    assert.match(tenDaysText, /^\d{4}-\d{2}-\d{2} 21:06$/);
  }

  const lastYear = new Date(now.getFullYear() - 1, 11, 31, 21, 6);
  assert.equal(Format.recordTime(lastYear.toISOString()), `${now.getFullYear() - 1}-12-31 21:06`);
  assert.equal(Format.recordTime(''), '');
  assert.equal(Format.recordTime('not-a-time'), '');
});

test('CL-FMT-12 领地归属日期用中文年月日', () => {
  const value = new Date(2026, 11, 2, 9, 30);
  assert.equal(Format.chineseDate(value.toISOString()), '2026年12月2日');
  assert.equal(Format.chineseDate(''), '');
});

test('CL-FMT-13 未发放原因短句与 UX 5.7 一致', () => {
  assert.equal(Format.resultShort(TerritoryResult.Open), '未闭合');
  assert.equal(Format.resultShort(TerritoryResult.Speed), '速度不符');
  assert.equal(Format.resultShort(TerritoryResult.TooBig), '超出上限');
  assert.equal(Format.resultShort(TerritoryResult.TooSmall), '面积不足');
  assert.equal(Format.resultShort(TerritoryResult.TooShort), '时间太短');
  assert.equal(Format.resultShort(TerritoryResult.Rejected), '轨迹无效');
  assert.equal(Format.resultShort(TerritoryResult.Pending), '领地待确认');
  assert.equal(Format.resultShort(TerritoryResult.Offline), '领地待确认');
  assert.equal(Format.resultShort(TerritoryResult.Granted), '');
});

test('CL-FMT-14 层名与开始按钮文字', () => {
  assert.equal(Format.sportName(Sport.Run), '跑步');
  assert.equal(Format.sportName(Sport.Ride), '骑行');
  assert.equal(Format.sportName(Sport.Walk), '步行');
  assert.equal(Format.startLabel(Sport.Run), '开始跑步');
  assert.equal(Format.startLabel(Sport.Ride), '开始骑行');
  assert.equal(Format.startLabel(Sport.Walk), '开始步行');
});

test('CL-FMT-15 单次上限的中文表达', () => {
  assert.equal(Format.maxAreaLabel(2000000), '2 km²');
  assert.equal(Format.maxAreaLabel(20000000), '20 km²');
  assert.equal(Format.maxAreaLabel(1000000), '1 km²');
  assert.equal(Format.maxAreaLabel(1500), '1,500 m²');
  assert.equal(Format.thousands(-1234), '-1,234');
  assert.equal(Format.pad2(5), '05');
});
