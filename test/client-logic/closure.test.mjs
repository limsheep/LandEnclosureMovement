/**
 * 体验逻辑 · 收口检测（Closure）
 *
 * 对应用例：CL-CLOSE-01 ~ CL-CLOSE-09。
 * 直接执行客户端 Closure.ets + Geo.ets，验证运动中提示与误判保护。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTypeScriptRuntime, importCommon } from '../lib/client-logic.mjs';

assertTypeScriptRuntime();
const { ClosureDetector } = await importCommon('Closure');
const { Sport } = await importCommon('Types');
const { Geo } = await importCommon('Geo');

const BASE_LAT = 30.28;
const BASE_LNG = 120.15;
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos(BASE_LAT * Math.PI / 180);

function toLatLng(xM, yM) {
  return [BASE_LAT + yM / M_PER_DEG_LAT, BASE_LNG + xM / M_PER_DEG_LNG];
}

/** 矩形边框坐标（米），不含重复的闭合点。 */
function rectCoords({ x0 = 0, y0 = 0, width = 200, height = 150, spacing = 10 } = {}) {
  const corners = [[x0, y0], [x0 + width, y0], [x0 + width, y0 + height], [x0, y0 + height]];
  const out = [];
  for (let edge = 0; edge < 4; edge++) {
    const [ax, ay] = corners[edge];
    const [bx, by] = corners[(edge + 1) % 4];
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.round(length / spacing));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  return out;
}

function makePoint(seq, xM, yM, { segment = 0, ts = 1700000000000 } = {}) {
  const [lat, lng] = toLatLng(xM, yM);
  return {
    seq,
    lat,
    lng,
    altitude: null,
    accuracy: 5,
    speed: 2.5,
    ts: ts + seq * 1000,
    segment
  };
}

function pointsFromCoords(coords, { segment = 0, closeLoop = true } = {}) {
  const list = closeLoop ? coords.concat([coords[0]]) : coords;
  return list.map(([x, y], index) => makePoint(index, x, y, { segment }));
}

function evaluate(sport, points) {
  const detector = new ClosureDetector(sport);
  detector.load(points);
  return detector.evaluate();
}

test('CL-CLOSE-01 一直沿直线走，不提示可收口', () => {
  const coords = [];
  for (let x = 0; x <= 400; x += 10) {
    coords.push([x, 0]);
  }
  const hint = evaluate(Sport.Run, pointsFromCoords(coords, { closeLoop: false }));
  assert.equal(hint.candidate, null);
  assert.equal(hint.withinThreshold, false);
  assert.equal(hint.previewAreaM2, 0);
});

test('CL-CLOSE-02 回到阈值内且路径足够：可收口并给出预计面积', () => {
  const points = pointsFromCoords(rectCoords({ width: 200, height: 150 }));
  const hint = evaluate(Sport.Run, points);
  assert.ok(hint.candidate !== null, '应检测到候选环');
  assert.equal(hint.candidate.eligible, true);
  assert.equal(hint.withinThreshold, true);
  assert.equal(hint.needCloserM, 0);
  assert.ok(hint.candidate.gapM < 30);
  assert.ok(Math.abs(hint.candidate.areaM2 - 30000) <= 900, `面积 ${hint.candidate.areaM2} 应接近 30000`);
  assert.ok(hint.previewAreaM2 > 0);
  assert.ok(hint.candidate.perimeterM >= 400);
  assert.ok(hint.candidate.ring.length >= 3);
});

test('CL-CLOSE-03 距可收口点在阈值 3 倍内：提示还差多少米', () => {
  // 先向正东 400 m，再折回到起点正北 50 m；最近较早点距离 50 m。
  const coords = [];
  for (let x = 0; x <= 400; x += 10) {
    coords.push([x, 0]);
  }
  for (let y = 10; y <= 50; y += 10) {
    const t = y / 50;
    coords.push([400 * (1 - t), y]);
  }
  const hint = evaluate(Sport.Run, pointsFromCoords(coords, { closeLoop: false }));
  assert.equal(hint.candidate, null);
  assert.equal(hint.withinThreshold, false);
  assert.equal(hint.needCloserM, 20);
  assert.ok(hint.nearestEarlierM >= 49 && hint.nearestEarlierM <= 52);
});

test('CL-CLOSE-04 距离很远时不给“再靠近”提示', () => {
  // 起点走到 150 m 外：超过闭合阈值（30 m）的 3 倍（90 m），不应提示靠近。
  const points = [makePoint(0, 0, 0), makePoint(1, 0, 150)];
  const hint = evaluate(Sport.Run, points);
  assert.equal(hint.candidate, null);
  assert.equal(hint.needCloserM, 0);
  assert.ok(hint.nearestEarlierM >= 149);
});

test('CL-CLOSE-05 路径太短的小环不能误判为可收口', () => {
  // 90 × 60 的环周长 300 m，低于跑步成环最短路径 320 m。
  const hint = evaluate(Sport.Run, pointsFromCoords(rectCoords({ width: 90, height: 60 })));
  assert.equal(hint.candidate, null);
  assert.equal(hint.withinThreshold, false);
  assert.equal(hint.previewAreaM2, 0);
});

test('CL-CLOSE-06 阈值内但面积不足：候选存在但不可收口', () => {
  // 200 × 9：周长 418 m 达标，面积 1,800 m² 低于跑步最小面积 2,000 m²。
  const hint = evaluate(Sport.Run, pointsFromCoords(rectCoords({ width: 200, height: 9 })));
  assert.ok(hint.candidate !== null);
  assert.equal(hint.candidate.eligible, false);
  assert.equal(hint.withinThreshold, true);
  assert.ok(hint.candidate.areaM2 < 2000);
});

test('CL-CLOSE-07 三层闭合阈值与最小面积不同', () => {
  // 92 × 62：面积 5,704 m²、周长 308 m。
  // 跑步：路径不足 320 m，不形成候选；步行：240 m 即够，可收口。
  const coords = rectCoords({ width: 92, height: 62 });
  assert.equal(evaluate(Sport.Run, pointsFromCoords(coords)).candidate, null);
  const walk = evaluate(Sport.Walk, pointsFromCoords(coords));
  assert.ok(walk.candidate !== null);
  assert.equal(walk.candidate.eligible, true);
  assert.equal(evaluate(Sport.Ride, pointsFromCoords(coords)).candidate, null);

  // 200 × 30：面积 6,000 m²。步行最小面积 1,500 可收口；跑步 2,000 也可；
  // 骑行最小面积 8,000、最短周长 1,000，不可。
  const second = rectCoords({ width: 200, height: 30 });
  assert.equal(evaluate(Sport.Ride, pointsFromCoords(second)).candidate, null);
  assert.ok(evaluate(Sport.Run, pointsFromCoords(second)).candidate !== null);
  assert.ok(evaluate(Sport.Walk, pointsFromCoords(second)).candidate !== null);
});

test('CL-CLOSE-08 暂停造成的分段之间不闭合', () => {
  const first = rectCoords({ width: 200, height: 150 }).slice(0, 35);
  const second = rectCoords({ width: 200, height: 150 }).slice(35).concat([[0, 0]]);
  const points = [
    ...first.map(([x, y], index) => makePoint(index, x, y, { segment: 0 })),
    ...second.map(([x, y], index) => makePoint(first.length + index, x, y, { segment: 1 }))
  ];
  const hint = evaluate(Sport.Run, points);
  assert.equal(hint.candidate, null);
  assert.equal(hint.previewAreaM2, 0);
});

test('CL-CLOSE-09 自交的 8 字环不作为可收口候选', () => {
  const corners = [[0, 0], [200, 200], [200, 0], [0, 200], [0, 0]];
  const coords = [];
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1];
    const [bx, by] = corners[i];
    const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 10));
    for (let s = i === 1 ? 0 : 1; s <= steps; s++) {
      const t = s / steps;
      coords.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  const hint = evaluate(Sport.Run, pointsFromCoords(coords, { closeLoop: false }));
  assert.ok(hint.candidate === null || hint.candidate.eligible === false);
});

test('CL-CLOSE-10 进程恢复后 load 已有轨迹仍能检测收口', () => {
  const points = pointsFromCoords(rectCoords({ width: 200, height: 150 }));
  const incremental = new ClosureDetector(Sport.Run);
  for (const point of points) {
    incremental.add(point);
  }
  const loaded = new ClosureDetector(Sport.Run);
  loaded.load(points);
  const a = incremental.evaluate();
  const b = loaded.evaluate();
  assert.equal(a.candidate === null, b.candidate === null);
  assert.ok(Math.abs(a.candidate.areaM2 - b.candidate.areaM2) < 1e-6);
  assert.ok(Math.abs(a.candidate.perimeterM - b.candidate.perimeterM) < 1e-6);
  assert.equal(a.needCloserM, b.needCloserM);
});
