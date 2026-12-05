import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCityStamps } from '../src/city-stamps.js';

/** 以 (lng, lat) 为中心的小方块 MultiPolygon。 */
function square(lng, lat, sideDeg = 0.001) {
  const half = sideDeg / 2;
  return {
    type: 'MultiPolygon',
    coordinates: [[[
      [lng - half, lat - half],
      [lng + half, lat - half],
      [lng + half, lat + half],
      [lng - half, lat + half],
      [lng - half, lat - half]
    ]]]
  };
}

test('城市印章按城市聚合面积与块数，并按面积降序', () => {
  const stamps = buildCityStamps([
    { id: 't1', geometry: square(120.15, 30.27), areaM2: 1200, acquiredAt: '2026-11-01T00:00:00.000Z' },
    { id: 't2', geometry: square(120.16, 30.28), areaM2: 800, acquiredAt: '2026-11-03T00:00:00.000Z' },
    { id: 't3', geometry: square(121.47, 31.23), areaM2: 5000, acquiredAt: '2026-11-02T00:00:00.000Z' }
  ]);
  assert.equal(stamps.total, 2);
  assert.equal(stamps.areaM2, 7000);
  assert.equal(stamps.cities[0].city, '上海');
  assert.equal(stamps.cities[0].areaM2, 5000);
  assert.equal(stamps.cities[1].city, '杭州');
  assert.equal(stamps.cities[1].areaM2, 2000);
  assert.equal(stamps.cities[1].territoryCount, 2);
  assert.equal(stamps.cities[1].firstAt, '2026-11-01T00:00:00.000Z');
});

test('没有领地时城市印章为空；几何在城市表 300 km 外不计入', () => {
  assert.deepEqual(buildCityStamps([]), { cities: [], total: 0, areaM2: 0 });
  const far = buildCityStamps([
    { id: 't1', geometry: square(-0.12, 51.5), areaM2: 900, acquiredAt: '2026-11-01T00:00:00.000Z' }
  ]);
  assert.equal(far.total, 0);
  assert.equal(far.areaM2, 0);
});
