import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areaOf,
  bboxString,
  devLogin,
  listTerritories,
  rectGeometry,
  startTestServer
} from './helpers.js';

test('视野查询：zoom<12 过滤小领地并简化，zoom≥12 返回全部且 300 块截断', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api, store } = env;
  const user = await devLogin(api, '地图浏览者');

  const big = rectGeometry({ x0: 0, y0: 0, width: 300, height: 300 });
  store.addTerritory({
    userId: user.user.id,
    sport: 'run',
    geometry: big,
    areaM2: areaOf(big)
  });

  // 300 块 100 × 100 的小领地，网格排布，互不重叠。
  let count = 0;
  for (let row = 0; row < 15; row++) {
    for (let col = 0; col < 20; col++) {
      const geometry = rectGeometry({
        x0: 500 + col * 120,
        y0: row * 120,
        width: 100,
        height: 100
      });
      store.addTerritory({
        userId: user.user.id,
        sport: 'run',
        geometry,
        areaM2: areaOf(geometry)
      });
      count++;
    }
  }
  assert.equal(count, 300);
  await store.save();

  const allBox = bboxString({ minX: -1000, minY: -1000, maxX: 4000, maxY: 3000 });

  const low = await listTerritories(api, user.token, 'run', allBox, 10);
  assert.equal(low.truncated, false);
  assert.equal(low.territories.length, 1, 'zoom<12 只返回 ≥ 50,000 m² 的领地');
  assert.ok(low.territories[0].areaM2 >= 50000);
  assert.equal(low.territories[0].geometry.type, 'MultiPolygon');

  const high = await listTerritories(api, user.token, 'run', allBox, 12);
  assert.equal(high.truncated, true);
  assert.equal(high.territories.length, 300, '单次最多 300 块');
  assert.ok(high.territories.every((territory) => territory.geometry.type === 'MultiPolygon'));

  // 小领地附近：zoom 10 看不到，zoom 12 能看到。
  const oneBox = bboxString({ minX: 480, minY: -20, maxX: 610, maxY: 120 });
  const smallLow = await listTerritories(api, user.token, 'run', oneBox, 10);
  assert.equal(smallLow.territories.length, 0);
  const smallHigh = await listTerritories(api, user.token, 'run', oneBox, 12);
  assert.equal(smallHigh.territories.length, 1);
  assert.ok(smallHigh.territories[0].areaM2 < 50000);

  // bbox 之外的领地不返回。
  const farBox = bboxString({ minX: 10000, minY: 10000, maxX: 10100, maxY: 10100 });
  const far = await listTerritories(api, user.token, 'run', farBox, 15);
  assert.equal(far.territories.length, 0);

  const detail = await api.ok('GET', `/territories/${high.territories[0].id}`, {
    token: user.token
  });
  assert.equal(detail.territory.geometry.type, 'MultiPolygon');
  assert.equal(detail.territory.owner.id, user.user.id);
});
