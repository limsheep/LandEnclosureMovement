/**
 * 体验流程 · 结算结果（EXP-SETTLE-01 ~ EXP-SETTLE-12）
 *
 * 覆盖发放、部分覆盖、整块划转、合并、五种未发放原因、幂等、离线补传
 * 与服务端原因文案。结算页直接使用这些字段与 result 枚举。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  assertAreaClose,
  countEvents,
  finishSession,
  getMe,
  loopPoints,
  pointsFromCoords,
  polylineCoords,
  runSession,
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

function slowLoop(options = { width: 200, height: 150, spacing: 10 }) {
  return loopPoints(options, { speed: 3, dtMs: 3330 });
}

test('EXP-SETTLE-01 已发放：净增面积、当前总值与几何一次返回', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '发放测试');
  const points = slowLoop();
  const { finish } = await runSession(api, user.token, 'run', points);

  assert.equal(finish.result, 'granted');
  assert.equal(finish.reason, null);
  assert.ok(finish.grantedAreaM2 > 0);
  assert.ok(finish.netGainM2 > 0);
  assert.equal(finish.gainedFromOthersM2, 0);
  assert.equal(finish.transferredWholeCount, 0);
  assertAreaClose(finish.netGainM2, finish.grantedAreaM2, 0.01, '首次发放净增等于新绘面积');
  assertAreaClose(finish.layerTotalM2, finish.netGainM2, 0.01);
  assert.equal(finish.geometry.type, 'MultiPolygon');
  assert.ok(finish.geometry.coordinates.length >= 1);
  assert.ok(finish.geometry.coordinates[0][0].length >= 3);
  assert.equal(finish.session.result, 'granted');
  assert.equal(finish.session.grantedAreaM2, finish.grantedAreaM2);
});

test('EXP-SETTLE-02 部分覆盖：相交部分归新用户，原主收到通知', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '原主人');
  const bob = await login(api, '新主人');

  await runSession(api, alice.token, 'run', slowLoop({ width: 300, height: 200, spacing: 10 }));
  const { finish } = await runSession(api, bob.token, 'run', slowLoop({
    x0: 200, y0: 0, width: 200, height: 200, spacing: 10
  }));

  assert.equal(finish.result, 'granted');
  assertAreaClose(finish.grantedAreaM2, 40000, 0.03, '新绘面积');
  assertAreaClose(finish.gainedFromOthersM2, 20000, 0.03, '从他人获得');
  assert.equal(finish.transferredWholeCount, 0);
  assertAreaClose(finish.netGainM2, 40000, 0.03);
  assertAreaClose(finish.layerTotalM2, 40000, 0.03);

  const aliceMe = await getMe(api, alice.token);
  assertAreaClose(aliceMe.layers.run.areaM2, 40000, 0.03);
  assertAreaClose(aliceMe.layers.run.lostTotalM2, 20000, 0.03);

  const notices = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(notices.unread, 1);
  const notice = notices.notifications[0];
  assert.equal(notice.event, 'partial_lost');
  assert.equal(notice.counterPartyNickname, '新主人');
  assertAreaClose(notice.areaM2, 20000, 0.03);
  assert.equal(notice.bbox.length, 4);

  const aliceLedger = await api.ok('GET', '/ledger?sport=run', { token: alice.token });
  assert.equal(countEvents(aliceLedger.entries, 'partial_lost'), 1);
  const bobLedger = await api.ok('GET', '/ledger?sport=run', { token: bob.token });
  assert.equal(countEvents(bobLedger.entries, 'gain'), 1);
});

test('EXP-SETTLE-03 新圈盖住旧领地 95% 以上：整块划转', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '整块失去');
  const bob = await login(api, '整块获得');

  await runSession(api, alice.token, 'run', slowLoop({ width: 200, height: 200, spacing: 10 }));
  const { finish } = await runSession(api, bob.token, 'run', slowLoop({
    x0: -5, y0: -5, width: 210, height: 210, spacing: 10
  }));

  assert.equal(finish.result, 'granted');
  assert.equal(finish.transferredWholeCount, 1);
  assertAreaClose(finish.gainedFromOthersM2, 40000, 0.03);
  assert.ok(finish.grantedAreaM2 > 43000);

  const aliceMe = await getMe(api, alice.token);
  assert.equal(aliceMe.layers.run.areaM2, 0);
  assert.equal(aliceMe.layers.run.territoryCount, 0);
  assertAreaClose(aliceMe.layers.run.lostTotalM2, 40000, 0.03);

  const notices = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(notices.notifications[0].event, 'whole_lost');
  assertAreaClose(notices.notifications[0].areaM2, 40000, 0.03);

  const aliceLedger = await api.ok('GET', '/ledger?sport=run', { token: alice.token });
  assert.equal(countEvents(aliceLedger.entries, 'whole_lost'), 1);
});

test('EXP-SETTLE-04 与自己的领地相距 3 m 内：合并成一块，面积不重复', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '合并测试');
  await runSession(api, user.token, 'run', slowLoop({ width: 200, height: 150, spacing: 10 }));
  const { finish } = await runSession(api, user.token, 'run', slowLoop({
    x0: 202, y0: 0, width: 200, height: 150, spacing: 10
  }));

  assert.equal(finish.result, 'granted');
  assertAreaClose(finish.grantedAreaM2, 30000, 0.03);
  assertAreaClose(finish.netGainM2, 30000, 0.03);
  assertAreaClose(finish.layerTotalM2, 60000, 0.03);

  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.territoryCount, 1, '两块应合并为一条领地记录');
  assertAreaClose(me.layers.run.areaM2, 60000, 0.03);
});

test('EXP-SETTLE-05 时长不足 60 秒：保存记录，不发放领地', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '时间太短');
  const points = loopPoints({ width: 200, height: 150, spacing: 10 }, { dtMs: 500, speed: 3 });
  const { finish } = await runSession(api, user.token, 'run', points);

  assert.equal(finish.result, 'too_short');
  assert.equal(finish.geometry, null);
  assert.equal(finish.grantedAreaM2, 0);
  assert.equal(finish.reason, '时长不足 60 秒');
  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.areaM2, 0);
  assert.equal(me.layers.run.sessionCount, 1);
});

test('EXP-SETTLE-06 面积不足：保存记录，不发放领地', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '面积不足');
  // 200 × 9 = 1,800 m²，低于跑步最小面积 2,000 m²。
  const points = loopPoints({ width: 200, height: 9, spacing: 10 }, { dtMs: 3330, speed: 3 });
  const { finish } = await runSession(api, user.token, 'run', points);

  assert.equal(finish.result, 'too_small');
  assert.equal(finish.geometry, null);
  assert.equal(finish.reason, '圈住的范围还不到最小面积');
});

test('EXP-SETTLE-07 超出单次上限：保存记录，不发放领地', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '太大一圈');
  // 1,500 × 1,500 = 2.25 km²，超过跑步单次上限 2 km²。
  const points = loopPoints({ width: 1500, height: 1500, spacing: 20 }, { dtMs: 1000, speed: 3 });
  const { finish } = await runSession(api, user.token, 'run', points);

  assert.equal(finish.result, 'too_big');
  assert.equal(finish.geometry, null);
  assert.equal(finish.reason, '单次跑步面积超出上限');
  assert.equal((await getMe(api, user.token)).layers.run.areaM2, 0);
});

test('EXP-SETTLE-08 速度不符：分层校验，只保留记录', async (t) => {
  const { api } = await withServer(t);
  const walker = await login(api, '快走的人');
  const rider = await login(api, '慢骑的人');
  const runner = await login(api, '超速跑者');

  // 步行 5 m/s = 18 km/h，远高于步行速度带 2–8 km/h。
  const walk = await runSession(api, walker.token, 'walk', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 5, dtMs: 2000 }
  ));
  assert.equal(walk.finish.result, 'speed');
  assert.equal(walk.finish.reason, '速度不符合步行');

  // 骑行 2 m/s = 7.2 km/h，低于骑行速度带 8–50 km/h。
  const ride = await runSession(api, rider.token, 'ride', loopPoints(
    { width: 400, height: 300, spacing: 20 },
    { speed: 2, dtMs: 10000 }
  ));
  assert.equal(ride.finish.result, 'speed');
  assert.equal(ride.finish.reason, '速度不符合骑行');

  // 跑步 15 m/s = 54 km/h，高于跑步速度带 6–25 km/h。
  const run = await runSession(api, runner.token, 'run', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 15, dtMs: 1000 }
  ));
  assert.equal(run.finish.result, 'speed');
  assert.equal(run.finish.reason, '速度不符合跑步');

  for (const token of [walker.token, rider.token, runner.token]) {
    const me = await getMe(api, token);
    assert.equal(me.layers.run.areaM2 + me.layers.ride.areaM2 + me.layers.walk.areaM2, 0);
  }
});

test('EXP-SETTLE-09 未闭合：reason 明确说明没有圈出区域', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '未闭合结算');
  const points = pointsFromCoords(
    polylineCoords([[0, 0], [300, 0], [300, 200], [0, 200]], 10),
    { closeLoop: false, speed: 3, dtMs: 1000 }
  );
  const { finish } = await runSession(api, user.token, 'run', points);
  assert.equal(finish.result, 'open');
  assert.equal(finish.reason, '未闭合，没有圈出有效区域');
  assert.equal(finish.geometry, null);
  assert.ok(finish.session.distanceM > 0);
});

test('EXP-SETTLE-10 重复提交同一会话：返回第一次结果，不重复发放', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '幂等结算');
  const points = slowLoop();
  const session = await startSession(api, user.token, 'run');
  await uploadPoints(api, user.token, session.id, points);

  const first = await finishSession(api, user.token, session.id, points);
  const second = await api.ok('POST', `/sessions/${session.id}/finish`, {
    token: user.token,
    body: { endedAt: points[points.length - 1].t, points }
  });

  assert.deepEqual(second, first);
  const me = await getMe(api, user.token);
  assertAreaClose(me.layers.run.areaM2, first.grantedAreaM2, 0.01);
  assert.equal(me.layers.run.territoryCount, 1);
  const entries = await api.ok('GET', '/ledger?sport=run', { token: user.token });
  assert.equal(countEvents(entries.entries, 'gain'), 1, '账本只应有一条获得');
});

test('EXP-SETTLE-11 离线补传：结束请求携带全部点列只结算一次', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '离线跑者');
  const points = slowLoop();

  // 模拟离线开始：会话建好，但点列一个都没上传。
  const session = await startSession(api, user.token, 'run');
  const finish = await finishSession(api, user.token, session.id, points);
  assert.equal(finish.result, 'granted');

  const retry = await finishSession(api, user.token, session.id, points);
  assert.deepEqual(retry, finish);
  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.territoryCount, 1);
  assertAreaClose(me.layers.run.areaM2, finish.grantedAreaM2, 0.01);
});

test('EXP-SETTLE-12 服务端未发放原因文案可直接给人看', async (t) => {
  const { api } = await withServer(t);
  const cases = [
    {
      name: '时长不足',
      sport: 'run',
      points: loopPoints({ width: 200, height: 150, spacing: 10 }, { dtMs: 500, speed: 3 }),
      reason: '时长不足 60 秒'
    },
    {
      name: '面积不足',
      sport: 'run',
      points: loopPoints({ width: 200, height: 9, spacing: 10 }, { dtMs: 3330, speed: 3 }),
      reason: '圈住的范围还不到最小面积'
    },
    {
      name: '超出上限',
      sport: 'run',
      points: loopPoints({ width: 1500, height: 1500, spacing: 20 }, { dtMs: 1000, speed: 3 }),
      reason: '单次跑步面积超出上限'
    },
    {
      name: '速度不符',
      sport: 'walk',
      points: loopPoints({ width: 200, height: 150, spacing: 10 }, { speed: 5, dtMs: 2000 }),
      reason: '速度不符合步行'
    }
  ];

  for (const item of cases) {
    const user = await login(api, `原因-${item.name}`);
    const { finish } = await runSession(api, user.token, item.sport, item.points);
    assert.notEqual(finish.result, 'granted', item.name);
    assert.equal(finish.reason, item.reason, item.name);
  }
});