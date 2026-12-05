import test from 'node:test';
import assert from 'node:assert/strict';
import { lostCoverageRatio } from '../src/settlement.js';

/** 以 (lng, lat) 为左下角、边长 0.001° 的方块 MultiPolygon（约 100 m 见方）。 */
const SIZE = 0.001;
const BASE_LNG = 120.15;
const BASE_LAT = 30.28;

function square(lng, lat, size) {
  return {
    type: 'MultiPolygon',
    coordinates: [[[
      [lng, lat],
      [lng + size, lat],
      [lng + size, lat + size],
      [lng, lat + size],
      [lng, lat]
    ]]]
  };
}

/** 十字形：横条 + 竖条，bbox 覆盖整块，真实面积约 36%。 */
function cross(lng, lat, size) {
  const band = size * 0.2;
  const cx = lng + size / 2 - band / 2;
  const cy = lat + size / 2 - band / 2;
  return {
    type: 'MultiPolygon',
    coordinates: [
      [[[lng, cy], [lng + size, cy], [lng + size, cy + band],
        [lng, cy + band], [lng, cy]]],
      [[[cx, lat], [cx + band, lat], [cx + band, lat + size],
        [cx, lat + size], [cx, lat]]]
    ]
  };
}

const LOST = {
  geometry: square(BASE_LNG, BASE_LAT, SIZE),
  bbox: [BASE_LNG, BASE_LAT, BASE_LNG + SIZE, BASE_LAT + SIZE],
  areaM2: 12000
};

test('有失地几何时用真实求交：bbox 100% 覆盖但实际 36% 不算夺回', () => {
  const closure = cross(BASE_LNG, BASE_LAT, SIZE);
  const ratio = lostCoverageRatio(LOST, closure, LOST.bbox);
  assert.ok(ratio < 0.5, `实际覆盖率 ${ratio} 应小于 0.5（bbox 会误判成 100%）`);
});

test('真实覆盖 80% 时算夺回', () => {
  const closure = square(BASE_LNG, BASE_LAT, SIZE * 0.9);
  const ratio = lostCoverageRatio(LOST, closure, LOST.bbox);
  assert.ok(ratio >= 0.5, `实际覆盖率 ${ratio} 应 >= 0.5`);
  assert.ok(ratio <= 1.0001);
});

test('没有失地几何时退回 bbox 近似（老数据兼容）', () => {
  const legacy = { bbox: LOST.bbox, areaM2: 12000 };
  const closure = square(BASE_LNG, BASE_LAT, SIZE * 0.9);
  const ratio = lostCoverageRatio(legacy, closure, LOST.bbox);
  assert.ok(ratio >= 0.5);
  assert.ok(lostCoverageRatio({ bbox: null }, closure, LOST.bbox) === 0);
});
