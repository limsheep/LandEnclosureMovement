import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSegments,
  computeTrackStats,
  extractClosure,
  splitSelfIntersectingRing
} from '../src/closure.js';
import { ringAreaM2 } from '../src/geo.js';
import { pointsFromCoords, toLngLat } from './helpers.js';

test('8 字形自交环拆成两个简单多边形并分别进入并集', () => {
  // 左边 120 × 120 + 右边 120 × 120，共用 (0,0)，每环周长 480 m 满足跑步下限。
  const size = 120;
  const left = [];
  const right = [];
  const step = 10;
  for (let x = 0; x < size; x += step) left.push([x, 0]);
  for (let y = 0; y < size; y += step) left.push([size, y]);
  for (let x = size; x > 0; x -= step) left.push([x, size]);
  for (let y = size; y > 0; y -= step) left.push([0, y]);

  // 右环从共用点 (0,0) 出发，逆时针绕回，再沿右边回到共用点附近。
  right.push([0, 0]);
  for (let x = -step; x >= -size; x -= step) right.push([x, 0]);
  for (let y = step; y < size; y += step) right.push([-size, y]);
  for (let x = -size + step; x <= 0; x += step) right.push([x, size]);
  for (let y = size - step; y > 0; y -= step) right.push([0, y]);

  const coords = left.concat(right);
  const points = pointsFromCoords(coords, { closeLoop: true });
  const closure = extractClosure(points, 'run');

  assert.equal(closure.segments.length, 1);
  assert.ok(closure.areaM2 > 0);
  assert.ok(Math.abs(closure.areaM2 - 2 * size * size) < 2 * size * size * 0.03,
    `8 字形面积 ${closure.areaM2} 应接近 ${2 * size * size}`);
});

test('自交蝴蝶结拆分后面积不重复也不丢失', () => {
  const meters = [[0, 0], [100, 100], [100, 0], [0, 100]];
  const ring = meters.map(([x, y]) => toLngLat(x, y));
  const pieces = splitSelfIntersectingRing(ring);
  assert.equal(pieces.length, 2);
  const total = pieces.reduce((sum, piece) => sum + ringAreaM2(piece), 0);
  assert.ok(Math.abs(total - 5000) < 150, `拆分面积 ${total} 应接近 5000`);
});

test('时长扣除轨迹段内部的实际暂停时间', () => {
  const base = Date.now();
  const points = [];
  for (let i = 0; i <= 12; i++) {
    const [lng, lat] = toLngLat(i * 10, 0);
    points.push({
      seq: i,
      lat,
      lng,
      altitude: null,
      accuracy: 5,
      speed: 3,
      t: new Date(base + i * 10000).toISOString(),
      tMs: base + i * 10000
    });
  }
  const withoutPause = computeTrackStats(points, {
    startedAt: new Date(base).toISOString(),
    endedAt: new Date(base + 120000).toISOString()
  });
  assert.equal(withoutPause.durationS, 120);

  const withPause = computeTrackStats(points, {
    startedAt: new Date(base).toISOString(),
    endedAt: new Date(base + 120000).toISOString(),
    pausedTotalMs: 30000,
    pauseIntervals: [{ startMs: base + 30000, endMs: base + 60000 }]
  });
  assert.equal(withPause.durationS, 90);
});

test('精度差于 40 m 的点丢弃，4 m 内抽稀，时间/距离缺口切段', () => {
  const base = Date.now();
  const p = (seq, x, y, { accuracy = 5, dt = 1000 } = {}) => {
    const [lng, lat] = toLngLat(x, y);
    return {
      seq,
      lat,
      lng,
      altitude: null,
      accuracy,
      speed: 3,
      t: new Date(base + seq * dt).toISOString(),
      tMs: base + seq * dt
    };
  };

  const points = [
    p(0, 0, 0),
    p(1, 2, 0), // 距上一个保留点 2 m，抽稀
    p(2, 10, 0),
    p(3, 20, 0, { accuracy: 55 }), // 精度差，丢弃
    p(4, 20, 0, { dt: 50000 }), // 50 s 缺口，切段
    p(5, 30, 0, { dt: 41000 })
  ];

  const segments = buildSegments(points, 'run');
  assert.equal(segments.length, 2);
  assert.deepEqual(segments[0].points.map((point) => point.seq), [0, 2]);
  assert.equal(segments[0].points[0].seq, 0);
  assert.equal(segments[1].points[0].seq, 4);
  assert.equal(segments[1].points[1].seq, 5);
});
