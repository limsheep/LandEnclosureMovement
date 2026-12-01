/**
 * 体验流程 · 我的与排行榜（EXP-MINE-01 ~ EXP-MINE-07）
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  areaOf,
  assertAreaClose,
  getMe,
  loopPoints,
  rectGeometry,
  runSession,
  seedTerritory,
  seedUser
} from '../lib/track.mjs';

async function withServer(t) {
  const env = await startServer();
  t.after(async () => {
    await env.close();
  });
  return env;
}

/** 北京附近的一块矩形（WGS84），用于城市榜区分。 */
function beijingGeometry(width = 300, height = 300) {
  const lat = 39.9042;
  const lng = 116.4074;
  const mLat = 111320;
  const mLng = 111320 * Math.cos(lat * Math.PI / 180);
  const corners = [
    [lng, lat],
    [lng + width / mLng, lat],
    [lng + width / mLng, lat + height / mLat],
    [lng, lat + height / mLat],
    [lng, lat]
  ];
  return { type: 'MultiPolygon', coordinates: [[corners]] };
}

function seedAt(store, user, sport, options, areaM2 = null) {
  const geometry = 'type' in options ? options : rectGeometry(options);
  return store.addTerritory({
    userId: user.id,
    sport,
    geometry,
    areaM2: areaM2 ?? areaOf(geometry)
  });
}

test('EXP-MINE-01 我的：三层分开统计面积、块数与运动数据', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '三层统计');
  await runSession(api, user.token, 'run', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 3, dtMs: 3330 }
  ));
  await runSession(api, user.token, 'ride', loopPoints(
    { width: 400, height: 300, spacing: 10 },
    { speed: 10, dtMs: 1000 }
  ));

  const me = await getMe(api, user.token);
  assertAreaClose(me.layers.run.areaM2, 30000, 0.03);
  assert.equal(me.layers.run.territoryCount, 1);
  assert.equal(me.layers.run.sessionCount, 1);
  assert.equal(me.layers.run.closedCount, 1);
  assertAreaClose(me.layers.run.gainedTotalM2, 30000, 0.03);
  assert.equal(me.layers.run.lostTotalM2, 0);
  assert.ok(me.layers.run.distanceM > 650);
  assert.ok(me.layers.run.durationS >= 220);

  assertAreaClose(me.layers.ride.areaM2, 120000, 0.03);
  assert.equal(me.layers.ride.territoryCount, 1);
  assert.ok(me.layers.ride.distanceM > 1300);

  assert.equal(me.layers.walk.areaM2, 0);
  assert.equal(me.layers.walk.territoryCount, 0);
  assert.equal(me.layers.walk.sessionCount, 0);
});

test('EXP-MINE-02 排行榜按当前领地面积排序，不按历史累计', async (t) => {
  const { api, store } = await withServer(t);
  const viewerA = await login(api, '当前七万');
  const userB = await login(api, '当前两万');
  const userC = seedUser(store, '当前七万五');

  seedAt(store, viewerA.user, 'run', { x0: 0, y0: 0, width: 700, height: 100 });
  seedAt(store, userB.user, 'run', { x0: 2000, y0: 0, width: 200, height: 100 });
  seedAt(store, userC, 'run', { x0: 3000, y0: 0, width: 750, height: 100 });
  // A 的历史累计获得 90,000（含已失去），当前只有 70,000；若按累计排序 A 会第一。
  store.addLedger({ userId: viewerA.user.id, sport: 'run', event: 'gain', areaM2: 90000 });
  store.addLedger({ userId: userC.id, sport: 'run', event: 'gain', areaM2: 75000 });

  const board = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: viewerA.token
  });
  assert.equal(board.entries[0].user.id, userC.id);
  assert.equal(board.entries[0].rank, 1);
  assertAreaClose(board.entries[0].areaM2, 75000, 0.01);
  assert.equal(board.entries[1].user.id, viewerA.user.id);
  assertAreaClose(board.entries[1].areaM2, 70000, 0.01);
  assert.equal(board.me.rank, 2);
  assert.equal(board.entries[2].user.id, userB.user.id);

  const me = await getMe(api, viewerA.token);
  assertAreaClose(me.layers.run.areaM2, 70000, 0.01);
  assertAreaClose(me.layers.run.gainedTotalM2, 90000, 0.01);
});

test('EXP-MINE-03 城市榜只含同城，全国榜跨城市', async (t) => {
  const { api, store } = await withServer(t);
  const hangzhou = await login(api, '杭州人');
  const beijing = await login(api, '北京人');
  seedAt(store, hangzhou.user, 'run', { x0: 0, y0: 0, width: 300, height: 100 });
  seedAt(store, beijing.user, 'run', beijingGeometry(300, 300), 90000);

  const city = await api.ok('GET', '/leaderboard?sport=run&scope=city&city=杭州', {
    token: hangzhou.token
  });
  assert.equal(city.city, '杭州');
  assert.equal(city.entries.length, 1);
  assert.equal(city.entries[0].user.id, hangzhou.user.id);
  assert.ok(city.entries.every((entry) => entry.user.id !== beijing.user.id));

  const national = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: hangzhou.token
  });
  assert.equal(national.entries.length, 2);
  assert.ok(national.entries.some((entry) => entry.user.id === beijing.user.id));
  assert.ok(national.entries.some((entry) => entry.user.id === hangzhou.user.id));
  assertAreaClose(national.entries[0].areaM2, 90000, 0.01);

  const meBeijing = await getMe(api, beijing.token);
  assert.equal(meBeijing.city, '北京');
});

test('EXP-MINE-04 榜单前 100 名，本人名次始终在底部', async (t) => {
  const { api, store } = await withServer(t);
  const viewer = await login(api, '第一百零一');
  for (let index = 0; index < 100; index++) {
    const rival = seedUser(store, `对手${index}`);
    seedAt(store, rival, 'run', {
      x0: 1000 + index * 500,
      y0: 0,
      width: 600,
      height: 100
    });
  }
  seedAt(store, viewer.user, 'run', { x0: 0, y0: 0, width: 300, height: 100 });

  const board = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: viewer.token
  });
  assert.equal(board.entries.length, 100);
  assert.ok(board.me !== null);
  assert.equal(board.me.rank, 101);
  assert.ok(!board.entries.some((entry) => entry.user.id === viewer.user.id));
  assertAreaClose(board.me.areaM2, 30000, 0.01);
});

test('EXP-MINE-05 没有领地时不进榜，榜单为空、本人栏为空', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '还没圈地');
  const national = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: user.token
  });
  assert.deepEqual(national.entries, []);
  assert.equal(national.me, null);

  const city = await api.ok('GET', '/leaderboard?sport=walk&scope=city', { token: user.token });
  assert.deepEqual(city.entries, []);
  assert.equal(city.me, null);
  assert.equal(city.city, null);
});

test('EXP-MINE-06 名次按面积递减，三层榜单互不混合', async (t) => {
  const { api, store } = await withServer(t);
  const first = seedUser(store, '跑步第一');
  const second = seedUser(store, '跑步第二');
  const third = seedUser(store, '跑步第三');
  const rider = seedUser(store, '骑行第一');
  seedAt(store, first, 'run', { x0: 0, y0: 0, width: 600, height: 100 });
  seedAt(store, second, 'run', { x0: 1000, y0: 0, width: 500, height: 100 });
  seedAt(store, third, 'run', { x0: 2000, y0: 0, width: 400, height: 100 });
  seedAt(store, rider, 'ride', { x0: 3000, y0: 0, width: 1000, height: 100 });

  const viewer = await login(api, '榜单观众');
  const run = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: viewer.token
  });
  assert.equal(run.entries.length, 3);
  assert.deepEqual(run.entries.map((entry) => entry.rank), [1, 2, 3]);
  assert.equal(run.entries[0].user.id, first.id);
  assert.equal(run.entries[1].user.id, second.id);
  assert.equal(run.entries[2].user.id, third.id);
  assert.ok(run.entries.every((entry) => entry.user.id !== rider.id));

  const ride = await api.ok('GET', '/leaderboard?sport=ride&scope=national', {
    token: viewer.token
  });
  assert.equal(ride.entries.length, 1);
  assert.equal(ride.entries[0].user.id, rider.id);
  assert.equal(ride.entries[0].rank, 1);
});

test('EXP-MINE-07 榜单参数非法时返回明确的 400', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '参数测试');
  const cases = [
    ['/leaderboard?scope=national', '缺少 sport'],
    ['/leaderboard?sport=run', '缺少 scope'],
    ['/leaderboard?sport=swim&scope=national', '非法 sport'],
    ['/leaderboard?sport=run&scope=world', '非法 scope'],
    ['/leaderboard?sport=run&scope=city&city=', '空城市']
  ];
  for (const [path, label] of cases) {
    const result = await api.raw('GET', path, { token: user.token });
    assert.equal(result.status, 400, label);
    assert.equal(result.body.error.code, 'INVALID_ARGUMENT', label);
    assert.ok(result.body.error.message.length > 0, label);
  }
});
