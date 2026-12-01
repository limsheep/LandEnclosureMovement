/**
 * 体验流程 · 记录（EXP-REC-01 ~ EXP-REC-05）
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

async function runPointsSession(api, token, sport, points) {
  const session = await startSession(api, token, sport);
  await uploadPoints(api, token, session.id, points);
  return finishSession(api, token, session.id, points);
}

test('EXP-REC-01 记录列表：按时间倒序，带距离、时长与结果', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '记录列表');

  // 三次运动，间隔 15 ms 保证 startedAt 可排序。
  const granted = await runSession(api, user.token, 'run', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 3, dtMs: 3330 }
  ));
  await new Promise((resolve) => setTimeout(resolve, 15));
  const short = await runPointsSession(api, user.token, 'walk', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { dtMs: 500, speed: 1.5 }
  ));
  await new Promise((resolve) => setTimeout(resolve, 15));
  const openPoints = pointsFromCoords(
    polylineCoords([[0, 0], [300, 0], [300, 200], [0, 200]], 10),
    { closeLoop: false }
  );
  const open = await runPointsSession(api, user.token, 'run', openPoints);

  assert.equal(granted.finish.result, 'granted');
  assert.equal(short.result, 'too_short');
  assert.equal(open.result, 'open');

  const list = await api.ok('GET', '/sessions?limit=50', { token: user.token });
  assert.equal(list.sessions.length, 3);
  assert.equal(list.sessions[0].sport, 'run');
  assert.equal(list.sessions[0].result, 'open');
  assert.equal(list.sessions[1].result, 'too_short');
  assert.equal(list.sessions[2].result, 'granted');
  for (const item of list.sessions) {
    assert.ok(item.startedAt.length > 0);
    assert.ok(item.distanceM >= 0);
    assert.ok(item.durationS >= 0);
  }

  const paged = await api.ok('GET', '/sessions?limit=2', { token: user.token });
  assert.equal(paged.sessions.length, 2);
  assert.equal(paged.sessions[0].id, list.sessions[0].id);
});

test('EXP-REC-02 记录详情：本人轨迹点按序号完整返回', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '记录详情');
  const points = loopPoints({ width: 200, height: 150, spacing: 10 }, { speed: 3, dtMs: 3330 });
  const { session } = await runSession(api, user.token, 'run', points);

  const detail = await api.ok('GET', `/sessions/${session.id}`, { token: user.token });
  assert.equal(detail.session.result, 'granted');
  assert.equal(detail.points.length, points.length);
  assert.deepEqual(detail.points.map((point) => point.seq), points.map((point) => point.seq));
  assert.ok(detail.points.every((point) => typeof point.lat === 'number'));
  assert.ok(detail.points.every((point) => typeof point.lng === 'number'));
  assert.ok(detail.points.every((point) => point.t.length > 0));
});

test('EXP-REC-03 删除记录：列表消失，地图领地不变', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '删除记录');
  const { session, finish } = await runSession(api, user.token, 'run', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 3, dtMs: 3330 }
  ));
  const meBefore = await getMe(api, user.token);
  const mapBefore = await listTerritories(api, user.token, 'run', bboxString());

  const deleted = await api.raw('DELETE', `/sessions/${session.id}`, { token: user.token });
  assert.equal(deleted.status, 204);

  const list = await api.ok('GET', '/sessions', { token: user.token });
  assert.equal(list.sessions.length, 0);
  const meAfter = await getMe(api, user.token);
  assertAreaClose(meAfter.layers.run.areaM2, meBefore.layers.run.areaM2, 0.001);
  const mapAfter = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(mapAfter.territories.length, mapBefore.territories.length);
  assert.equal(mapAfter.territories[0].id, mapBefore.territories[0].id);
  assertAreaClose(mapAfter.territories[0].areaM2, finish.grantedAreaM2, 0.01);
});

test('EXP-REC-04 重复删除同一条记录返回 404', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '重复删除');
  const session = await startSession(api, user.token, 'run');
  const first = await api.raw('DELETE', `/sessions/${session.id}`, { token: user.token });
  assert.equal(first.status, 204);
  const second = await api.raw('DELETE', `/sessions/${session.id}`, { token: user.token });
  assert.equal(second.status, 404);
  assert.equal(second.body.error.code, 'NOT_FOUND');
});

test('EXP-REC-05 别人的记录不能看也不能删', async (t) => {
  const { api } = await withServer(t);
  const owner = await login(api, '记录主人');
  const other = await login(api, '别人');
  const { session } = await runSession(api, owner.token, 'run', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 3, dtMs: 3330 }
  ));

  const read = await api.raw('GET', `/sessions/${session.id}`, { token: other.token });
  assert.equal(read.status, 403);
  assert.equal(read.body.error.code, 'FORBIDDEN');

  const remove = await api.raw('DELETE', `/sessions/${session.id}`, { token: other.token });
  assert.equal(remove.status, 403);
  assert.equal(remove.body.error.code, 'FORBIDDEN');

  const still = await api.ok('GET', `/sessions/${session.id}`, { token: owner.token });
  assert.equal(still.session.id, session.id);
});
