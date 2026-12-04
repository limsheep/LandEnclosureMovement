/**
 * 体验流程 · 地图（EXP-MAP-01 ~ EXP-MAP-10）
 *
 * 覆盖空地图、三层切换、视野/缩放、截断提示、领地详情、放弃、可见性。
 * 全部通过真实 HTTP 接口断言客户端拿到的数据；每个用例独立起服务。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  assertAreaClose,
  bboxString,
  getMe,
  listTerritories,
  loopPoints,
  runSession,
  seedTerritory,
  seedUser,
  startSession,
  uploadPoints
} from '../lib/track.mjs';

async function withServer(t) {
  const env = await startServer();
  t.after(async () => {
    await env.close();
  });
  return env;
}

function ridePoints(options = { width: 400, height: 300, spacing: 20 }) {
  return loopPoints(options, { speed: 10 });
}

test('EXP-MAP-01 新用户地图没有领地，仍可正常查询', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '空地图用户');
  const result = await listTerritories(api, user.token, 'run', bboxString());
  assert.deepEqual(result, { territories: [], truncated: false });
});

test('EXP-MAP-02 切换运动层只返回该层领地', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '三层切换');

  await runSession(api, user.token, 'run', loopPoints({ width: 200, height: 150, spacing: 10 }));
  await runSession(api, user.token, 'ride', ridePoints());
  await runSession(api, user.token, 'walk', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 1.5 }
  ));

  const run = await listTerritories(api, user.token, 'run', bboxString());
  const ride = await listTerritories(api, user.token, 'ride', bboxString());
  const walk = await listTerritories(api, user.token, 'walk', bboxString());

  assert.equal(run.territories.length, 1);
  assert.equal(ride.territories.length, 1);
  assert.equal(walk.territories.length, 1);
  assert.equal(run.territories[0].sport, 'run');
  assert.equal(ride.territories[0].sport, 'ride');
  assert.equal(walk.territories[0].sport, 'walk');
  assertAreaClose(run.territories[0].areaM2, 30000, 0.03);
  assertAreaClose(ride.territories[0].areaM2, 120000, 0.03);
  assertAreaClose(walk.territories[0].areaM2, 30000, 0.03);
});

test('EXP-MAP-03 缩放低于 12 只返回 0.05 km² 以上领地，放大后全部可见', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '缩放测试');
  // 小领地 19,600 m²（< 50,000），大领地 90,000 m²。
  await runSession(api, user.token, 'run', loopPoints({ width: 140, height: 140, spacing: 5 }));
  await runSession(api, user.token, 'run', loopPoints(
    { x0: 300, y0: 0, width: 300, height: 300, spacing: 10 }
  ));

  const far = await listTerritories(api, user.token, 'run', bboxString(), 11);
  assert.equal(far.territories.length, 1);
  assertAreaClose(far.territories[0].areaM2, 90000, 0.05);

  const near = await listTerritories(api, user.token, 'run', bboxString(), 12);
  assert.equal(near.territories.length, 2);
  const areas = near.territories.map((item) => item.areaM2).sort((a, b) => a - b);
  assertAreaClose(areas[0], 19600, 0.05);
  assertAreaClose(areas[1], 90000, 0.05);
});

test('EXP-MAP-04 视野按 bbox 过滤，面积大的排前面', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '视野过滤');
  await runSession(api, user.token, 'run', loopPoints({ width: 200, height: 150, spacing: 10 }));
  await runSession(api, user.token, 'run', loopPoints(
    { x0: 500, y0: 0, width: 300, height: 200, spacing: 10 }
  ));

  const local = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(local.territories.length, 2);
  assert.ok(local.territories[0].areaM2 >= local.territories[1].areaM2);
  assertAreaClose(local.territories[0].areaM2, 60000, 0.03);
  assertAreaClose(local.territories[1].areaM2, 30000, 0.03);

  // 北京视野不应返回杭州的领地。
  const beijingBox = '116.30,39.85,116.50,39.95';
  const far = await listTerritories(api, user.token, 'run', beijingBox);
  assert.equal(far.territories.length, 0);
});

test('EXP-MAP-05 单次最多 300 块，超出时提示放大地图', async (t) => {
  const { api, store } = await withServer(t);
  const viewer = await login(api, '截断观察者');
  const owner = seedUser(store, '大地主');
  for (let index = 0; index < 301; index++) {
    seedTerritory(store, owner, 'run', {
      x0: (index % 20) * 400,
      y0: Math.floor(index / 20) * 400,
      width: 300,
      height: 300
    });
  }
  const result = await listTerritories(api, viewer.token, 'run', bboxString({
    minX: -1000,
    minY: -1000,
    maxX: 9000,
    maxY: 9000
  }), 15);
  assert.equal(result.territories.length, 300);
  assert.equal(result.truncated, true);
});

test('EXP-MAP-06 领地详情包含层、主人、面积与成为主人的时间', async (t) => {
  const { api } = await withServer(t);
  const owner = await login(api, '领地主人');
  const viewer = await login(api, '路过的人');
  await runSession(api, owner.token, 'run', loopPoints({ width: 200, height: 150, spacing: 10 }));

  const map = await listTerritories(api, viewer.token, 'run', bboxString());
  const id = map.territories[0].id;
  const detail = await api.ok('GET', `/territories/${id}`, { token: viewer.token });
  const territory = detail.territory;
  assert.equal(territory.sport, 'run');
  assert.equal(territory.owner.id, owner.user.id);
  assert.equal(territory.owner.nickname, '领地主人');
  assert.match(territory.owner.shortCode, /^[A-Z0-9]{6}$/);
  assertAreaClose(territory.areaM2, 30000, 0.03);
  assert.equal(territory.lineageId, territory.id, '新领地 lineageId 等于 territoryId');
  assert.equal(territory.revision, 1);
  assert.equal(territory.name, '');
  assert.ok(Date.parse(territory.acquiredAt) > 0);
  assert.ok(Date.parse(territory.updatedAt) >= Date.parse(territory.acquiredAt));
  assert.equal(territory.geometry.type, 'MultiPolygon');
});

test('EXP-MAP-07 不能放弃别人的领地', async (t) => {
  const { api } = await withServer(t);
  const owner = await login(api, '被冒犯的主人');
  const other = await login(api, '路过的人');
  await runSession(api, owner.token, 'run', loopPoints({ width: 200, height: 150, spacing: 10 }));
  const map = await listTerritories(api, other.token, 'run', bboxString());

  const result = await api.raw('DELETE', `/territories/${map.territories[0].id}`, {
    token: other.token
  });
  assert.equal(result.status, 403);
  assert.equal(result.body.error.code, 'FORBIDDEN');
  assert.ok(result.body.error.message.includes('自己的领地'));
});

test('EXP-MAP-08 放弃后范围变为无主，不退回给上一任主人', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '先到阿甲');
  const bob = await login(api, '后来阿乙');

  await runSession(api, alice.token, 'run', loopPoints({ width: 300, height: 200, spacing: 10 }));
  await runSession(api, bob.token, 'run', loopPoints({ x0: 180, width: 200, height: 200, spacing: 10 }));

  const bobMap = await listTerritories(api, bob.token, 'run', bboxString());
  assert.equal(bobMap.territories.length, 2);
  const bobTerritory = bobMap.territories.find((item) => item.owner.id === bob.user.id);
  assert.ok(bobTerritory);
  assertAreaClose(bobTerritory.areaM2, 40000, 0.03);

  const abandoned = await api.raw('DELETE', `/territories/${bobTerritory.id}`, { token: bob.token });
  assert.equal(abandoned.status, 204);

  const aliceMe = await getMe(api, alice.token);
  assertAreaClose(aliceMe.layers.run.areaM2, 36000, 0.03, '阿甲不应拿回放弃的区域');
  const after = await listTerritories(api, alice.token, 'run', bboxString());
  assert.equal(after.territories.length, 1);
  assert.equal(after.territories[0].owner.id, alice.user.id);
});

test('EXP-MAP-09 进行中的轨迹不可见，轨迹点只有本人能看', async (t) => {
  const { api } = await withServer(t);
  const mover = await login(api, '正在跑步的人');
  const watcher = await login(api, '看地图的人');
  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const session = await startSession(api, mover.token, 'run');
  await uploadPoints(api, mover.token, session.id, points);

  const watcherMap = await listTerritories(api, watcher.token, 'run', bboxString());
  assert.equal(watcherMap.territories.length, 0, '未结算的轨迹不应出现在别人的地图上');

  const forbidden = await api.raw('GET', `/sessions/${session.id}`, { token: watcher.token });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.body.error.code, 'FORBIDDEN');

  const mine = await api.ok('GET', `/sessions/${session.id}`, { token: mover.token });
  assert.equal(mine.points.length, points.length);
  const watcherList = await api.ok('GET', '/sessions', { token: watcher.token });
  assert.equal(watcherList.sessions.length, 0);
});

test('EXP-MAP-10 同一块地理范围在三个运动层可以各有主人', async (t) => {
  const { api } = await withServer(t);
  const runner = await login(api, '跑步主人');
  const rider = await login(api, '骑行主人');
  const walker = await login(api, '步行主人');
  const ring = { width: 400, height: 300, spacing: 20 };

  await runSession(api, runner.token, 'run', loopPoints(ring));
  await runSession(api, rider.token, 'ride', loopPoints(ring, { speed: 10 }));
  await runSession(api, walker.token, 'walk', loopPoints(ring, { speed: 1.5 }));

  const run = await listTerritories(api, runner.token, 'run', bboxString());
  const ride = await listTerritories(api, rider.token, 'ride', bboxString());
  const walk = await listTerritories(api, walker.token, 'walk', bboxString());

  assert.equal(run.territories.length, 1);
  assert.equal(ride.territories.length, 1);
  assert.equal(walk.territories.length, 1);
  assert.equal(run.territories[0].owner.id, runner.user.id);
  assert.equal(ride.territories[0].owner.id, rider.user.id);
  assert.equal(walk.territories[0].owner.id, walker.user.id);

  // 三层面积相同也互不影响：每一层的 /me 只算自己。
  const runnerMe = await getMe(api, runner.token);
  assertAreaClose(runnerMe.layers.run.areaM2, 120000, 0.03);
  assert.equal(runnerMe.layers.ride.areaM2, 0);
  assert.equal(runnerMe.layers.walk.areaM2, 0);
});
