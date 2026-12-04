/**
 * 体验流程 · 2.0 P0 地基（EXP-P0-01 ~ EXP-P0-07）
 *
 * D8 1 m² 碎片、D9 稳定领地身份、结算限流、速度/坐标交叉校验、
 * 8 秒结算超时（超时记录保留可重试）。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  assertAreaClose,
  bboxString,
  finishSession,
  getMe,
  listTerritories,
  loopPoints,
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

function territoryOf(map, ownerId) {
  return map.territories.find((item) => item.owner.id === ownerId) ?? null;
}

test('EXP-P0-01 D8：被切出的 50 m² 碎片仍归原主，不被静默删除', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '碎片原主');
  const bob = await login(api, '碎片切割者');

  // 阿甲 300 × 200 = 60,000 m²。
  await runSession(api, alice.token, 'run', slowLoop({ width: 300, height: 200, spacing: 10 }));
  const beforeAlice = await getMe(api, alice.token);
  assertAreaClose(beforeAlice.layers.run.areaM2, 60000, 0.03);

  // 阿乙竖着切走 0..299.75 m：留下左侧 20,000 m² 与右侧 0.25 × 200 = 50 m² 碎片。
  const { finish } = await runSession(api, bob.token, 'run', slowLoop({
    x0: 100, y0: -10, width: 199.75, height: 220, spacing: 10
  }));
  assert.equal(finish.result, 'granted');
  assertAreaClose(finish.gainedFromOthersM2, 39950, 0.03);

  const aliceMe = await getMe(api, alice.token);
  assertAreaClose(aliceMe.layers.run.areaM2, 20050, 0.01, '50 m² 碎片必须保留');
  assertAreaClose(aliceMe.layers.run.lostTotalM2, 39950, 0.01, '失去面积不得超过实际相交面积');
  assert.equal(aliceMe.layers.run.territoryCount, 1);

  const map = await listTerritories(api, alice.token, 'run', bboxString());
  const aliceTerritory = territoryOf(map, alice.user.id);
  assert.ok(aliceTerritory);
  assert.ok(aliceTerritory.geometry.coordinates.length >= 2, '剩余领地应包含两个组件');
});

test('EXP-P0-02 D9：部分失去时 territoryId 不变，revision 递增', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '部分失去原主');
  const bob = await login(api, '部分覆盖者');
  await runSession(api, alice.token, 'run', slowLoop({ width: 300, height: 200, spacing: 10 }));

  const beforeMap = await listTerritories(api, alice.token, 'run', bboxString());
  const before = territoryOf(beforeMap, alice.user.id);
  assert.ok(before);
  assert.equal(before.revision, 1);
  assert.equal(before.lineageId, before.id);

  await runSession(api, bob.token, 'run', slowLoop({
    x0: 0, y0: 0, width: 100, height: 200, spacing: 10
  }));

  const afterMap = await listTerritories(api, alice.token, 'run', bboxString());
  const after = territoryOf(afterMap, alice.user.id);
  assert.ok(after);
  assert.equal(after.id, before.id, '部分失去不换 territoryId');
  assert.equal(after.lineageId, before.lineageId);
  assert.equal(after.revision, 2, '部分失去 revision 递增');
  assert.equal(after.acquiredAt, before.acquiredAt, '部分失去不改变成为主人的时间');
  assertAreaClose(after.areaM2, 40000, 0.03);
});

test('EXP-P0-03 D9：整块划转只换主人，id / lineage 保留，revision 递增', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '整块原主');
  const bob = await login(api, '整块夺主');
  await runSession(api, alice.token, 'run', slowLoop({ width: 200, height: 200, spacing: 10 }));

  const beforeMap = await listTerritories(api, alice.token, 'run', bboxString());
  const before = territoryOf(beforeMap, alice.user.id);
  assert.ok(before);

  const { finish } = await runSession(api, bob.token, 'run', slowLoop({
    x0: -5, y0: -5, width: 210, height: 210, spacing: 10
  }));
  assert.equal(finish.transferredWholeCount, 1);

  const afterMap = await listTerritories(api, bob.token, 'run', bboxString());
  const after = territoryOf(afterMap, bob.user.id);
  assert.ok(after);
  assert.equal(after.id, before.id);
  assert.equal(after.lineageId, before.lineageId);
  assert.equal(after.revision, 2);
  assert.equal(territoryOf(afterMap, alice.user.id), null);

  const ledger = await api.ok('GET', '/ledger?sport=run', { token: alice.token });
  assert.ok(ledger.entries.some((entry) => entry.event === 'whole_lost'));
});

test('EXP-P0-04 D9：合并保留存续领地 id，只递增 revision', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '合并存续');
  await runSession(api, user.token, 'run', slowLoop({ width: 200, height: 150, spacing: 10 }));
  const beforeMap = await listTerritories(api, user.token, 'run', bboxString());
  const before = territoryOf(beforeMap, user.user.id);
  assert.ok(before);

  // 相距 2 m，触发 3 m 合并；新圈没有自己的领地，存续的是原领地。
  await runSession(api, user.token, 'run', slowLoop({
    x0: 202, y0: 0, width: 200, height: 150, spacing: 10
  }));
  const afterMap = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(afterMap.territories.length, 1);
  const after = afterMap.territories[0];
  assert.equal(after.id, before.id, '合并保留存续领地 id');
  assert.equal(after.lineageId, before.lineageId);
  assert.equal(after.revision, 2);
  assertAreaClose(after.areaM2, 60000, 0.03);
});

test('EXP-P0-05 结算限流：第 7 次返回 SETTLE_RATE_LIMIT，幂等重放不计数', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '限流体验');
  let lastId = '';
  for (let index = 0; index < 6; index++) {
    const session = await startSession(api, user.token, 'run');
    await finishSession(api, user.token, session.id);
    lastId = session.id;
  }
  const replay = await api.raw('POST', `/sessions/${lastId}/finish`, {
    token: user.token,
    body: {}
  });
  assert.equal(replay.status, 200, '已结束会话重放不消耗额度');

  const blockedSession = await startSession(api, user.token, 'run');
  const blocked = await api.raw('POST', `/sessions/${blockedSession.id}/finish`, {
    token: user.token,
    body: { endedAt: new Date().toISOString() }
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'SETTLE_RATE_LIMIT');
  assert.equal(blocked.body.error.message, '结算太频繁，请稍后再试');
});

test('EXP-P0-06 速度/坐标交叉校验：上报速度明显快于坐标推算时拒绝发放', async (t) => {
  const { api } = await withServer(t);
  const fake = await login(api, '刷速度的人');

  // 上报 2.22 m/s（8 km/h，在跑步速度带内），但坐标每 10 s 只走 10 m（1 m/s）。
  const points = loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 2.22, dtMs: 10000 }
  );
  const { finish } = await runSession(api, fake.token, 'run', points);
  assert.equal(finish.result, 'speed');
  assert.equal(finish.reason, '速度不符合跑步');
  assertAreaClose(finish.grantedAreaM2, 0, 1);
});

test('EXP-P0-07 结算 8 秒超时：返回 SETTLE_TIMEOUT，恢复后重试仍可发放', async (t) => {
  const { api, store } = await withServer(t);
  const user = await login(api, '超时重试');
  const points = slowLoop();
  const session = await startSession(api, user.token, 'run');
  await uploadPoints(api, user.token, session.id, points);

  // 模拟“结算计划阶段已超过 8s”：进入 planSettlement 后让时钟跳到 +20s，
  // 触发服务端的 deadline 检查；超时发生在写库前，记录保持可重试。
  const realNow = Date.now;
  const originalTerritoriesForSport = store.territoriesForSport;
  store.territoriesForSport = function patchedTerritoriesForSport(...args) {
    Date.now = () => realNow() + 20000;
    return originalTerritoriesForSport.apply(this, args);
  };
  let timedOut;
  try {
    timedOut = await api.raw('POST', `/sessions/${session.id}/finish`, {
      token: user.token,
      body: { endedAt: points[points.length - 1].t }
    });
  } finally {
    Date.now = realNow;
    store.territoriesForSport = originalTerritoriesForSport;
  }
  assert.equal(timedOut.status, 504);
  assert.equal(timedOut.body.error.code, 'SETTLE_TIMEOUT');
  assert.equal(timedOut.body.error.message, '结算超时，记录已保留，请重试');

  const retry = await finishSession(api, user.token, session.id, points);
  assert.equal(retry.result, 'granted');
  const me = await getMe(api, user.token);
  assertAreaClose(me.layers.run.areaM2, retry.grantedAreaM2, 0.01);
});
