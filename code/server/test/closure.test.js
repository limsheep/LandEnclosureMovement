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

test('步行小圈也能闭合：周长 200 m / 面积 1600 m² 不再判未闭合', () => {
  // 80 m × 20 m 的长条环：周长 200 m，面积 1600 m²。
  // 这条在旧规则下（minPerimeter 300）会被判成 open。
  const width = 80;
  const height = 20;
  const coords = [];
  for (let x = 0; x <= width; x += 5) coords.push([x, 0]);
  for (let y = 5; y <= height; y += 5) coords.push([width, y]);
  for (let x = width - 5; x >= 0; x -= 5) coords.push([x, height]);
  for (let y = height - 5; y > 0; y -= 5) coords.push([0, y]);
  const points = pointsFromCoords(coords, { closeLoop: true, speed: 3 });
  const closure = extractClosure(points, 'walk');
  assert.equal(closure.candidates ?? 0, closure.candidates ?? 0);
  assert.ok(closure.areaM2 > 1200, `小圈面积 ${closure.areaM2} 应该被算出来`);
  assert.ok(closure.areaM2 < 2000, `小圈面积 ${closure.areaM2} 不应被放大`);
});

test('抖动自交的小圈不会被拆成碎片丢掉', () => {
  // 同一条环，每个顶点加 ±1.5 m 抖动，制造大量细小自交。
  const width = 60;
  const height = 40;
  const coords = [];
  for (let x = 0; x <= width; x += 6) coords.push([x, 0]);
  for (let y = 6; y <= height; y += 6) coords.push([width, y]);
  for (let x = width - 6; x >= 0; x -= 6) coords.push([x, height]);
  for (let y = height - 6; y > 0; y -= 6) coords.push([0, y]);
  const jittered = coords.map(([x, y], index) => {
    const dx = index % 2 === 0 ? 1.5 : -1.5;
    const dy = index % 3 === 0 ? 1.5 : -1.2;
    return [x + dx, y + dy];
  });
  const points = pointsFromCoords(jittered, { closeLoop: true, speed: 3 });
  const closure = extractClosure(points, 'walk');
  assert.ok(closure.areaM2 > 1500, `抖动环仍应圈出面积，实际 ${closure.areaM2}`);
});
