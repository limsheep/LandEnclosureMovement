import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSpeed } from '../src/speed.js';

function pointsWithSpeeds(speeds, { dtMs = 1000 } = {}) {
  const start = Date.now();
  return speeds.map((speed, index) => ({
    seq: index,
    lat: 30.28,
    lng: 120.15 + index * 0.00001,
    altitude: null,
    accuracy: 5,
    speed,
    t: new Date(start + index * dtMs).toISOString(),
    tMs: start + index * dtMs
  }));
}

test('速度带外移动点占比 > 20% 判失败', () => {
  // 跑步速度带 6–25 km/h。30 个点里 7 个 30 km/h（8.33 m/s），占 23.3%。
  const speeds = new Array(23).fill(4).concat(new Array(7).fill(8.33));
  const result = checkSpeed(pointsWithSpeeds(speeds), 'run');
  assert.equal(result.bandFailed, true);
  assert.equal(result.ratio > 0.2, true);
  assert.equal(result.ok, false);
});

test('连续 10 秒超速污染判失败，即使带外占比不到 20%', () => {
  // 60 个 4 m/s 的合法移动点 + 12 个 11 m/s（39.6 km/h）的超速点。
  // 超速占比 12/72 = 16.7% < 20%，但连续 11 秒超过 35 km/h。
  const speeds = new Array(60).fill(4).concat(new Array(12).fill(11));
  const result = checkSpeed(pointsWithSpeeds(speeds), 'run');
  assert.equal(result.bandFailed, false);
  assert.equal(result.overSpeed, true);
  assert.equal(result.ok, false);
});

test('步行速度带 2–8 km/h：骑行速度全部落带外', () => {
  const speeds = new Array(40).fill(6); // 21.6 km/h
  const result = checkSpeed(pointsWithSpeeds(speeds), 'walk');
  assert.equal(result.ok, false);
  assert.equal(result.ratio, 1);
});

test('上报速度明显快于坐标推算：交叉校验拒绝', () => {
  // 每个点约 1 m/s 的坐标位移，上报 4 m/s，超过 30% 偏差。
  const result = checkSpeed(pointsWithSpeeds(new Array(20).fill(4)), 'run');
  assert.equal(result.crossCheckFailed, true);
  assert.equal(result.ok, false);
});

test('没有移动点时速度校验通过（静止点不计入分母）', () => {
  const speeds = new Array(20).fill(0);
  const result = checkSpeed(pointsWithSpeeds(speeds), 'run');
  assert.equal(result.ok, true);
  assert.equal(result.movingCount, 0);
  assert.equal(result.ratio, 0);
});
