/**
 * 体验流程 · 运动中与结束（EXP-WORK-01 ~ EXP-WORK-06）
 *
 * 覆盖运动中数据、暂停/继续、分段缺口、点位幂等与输入校验、未闭合结束。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  bboxString,
  finishSession,
  getMe,
  listTerritories,
  loopPoints,
  pointsFromCoords,
  polylineCoords,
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

/** 跑步 3 m/s、10 m 一个点：1 s 采样应约 3330 ms。 */
function runPoints() {
  return loopPoints({ width: 200, height: 150, spacing: 10 }, { speed: 3, dtMs: 3330 });
}

function ridePoints() {
  return loopPoints({ width: 400, height: 300, spacing: 10 }, { speed: 10, dtMs: 1000 });
}

test('EXP-WORK-01 运动中数据：跑步配速、骑行速度、时长与距离', async (t) => {
  const { api } = await withServer(t);
  const runner = await login(api, '配速跑者');
  const rider = await login(api, '速度骑手');

  const runSession = await startSession(api, runner.token, 'run');
  const run = runPoints();
  await uploadPoints(api, runner.token, runSession.id, run);
  const runFinish = await finishSession(api, runner.token, runSession.id, run);
  assert.equal(runFinish.result, 'granted');
  assert.ok(runFinish.session.distanceM > 650);
  assert.ok(runFinish.session.durationS >= 220);
  assert.equal(runFinish.session.avgSpeedKmh, null);
  assert.ok(runFinish.session.avgPaceSecPerKm > 300);
  assert.ok(runFinish.session.avgPaceSecPerKm < 360);
  assert.ok(runFinish.session.movingDurationS > 0);

  const rideSession = await startSession(api, rider.token, 'ride');
  const ride = ridePoints();
  await uploadPoints(api, rider.token, rideSession.id, ride);
  const rideFinish = await finishSession(api, rider.token, rideSession.id, ride);
  assert.equal(rideFinish.result, 'granted');
  assert.ok(rideFinish.session.distanceM > 1300);
  assert.equal(rideFinish.session.avgPaceSecPerKm, null);
  assert.ok(rideFinish.session.avgSpeedKmh > 34);
  assert.ok(rideFinish.session.avgSpeedKmh < 38);
});

test('EXP-WORK-02 暂停后再继续：记录不中断，结束时正常结算', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '暂停继续');
  const points = runPoints();
  const session = await startSession(api, user.token, 'run');

  await uploadPoints(api, user.token, session.id, points.slice(0, 20));
  const paused = await api.ok('POST', `/sessions/${session.id}/pause`, { token: user.token });
  assert.equal(paused.session.status, 'active');
  const resumed = await api.ok('POST', `/sessions/${session.id}/resume`, { token: user.token });
  assert.equal(resumed.session.status, 'active');
  await uploadPoints(api, user.token, session.id, points.slice(20));

  const finish = await finishSession(api, user.token, session.id, points);
  assert.equal(finish.result, 'granted');
  assert.ok(finish.session.distanceM > 650);
  assert.ok(finish.session.durationS >= 220);

  // 暂停接口重复调用不应报错。
  const pauseAgain = await api.raw('POST', `/sessions/${session.id}/pause`, {
    token: user.token
  });
  assert.equal(pauseAgain.status, 400, '已结束的会话不能再暂停');
});

test('EXP-WORK-03 分段缺口不连成领地边：暂停 60 秒后同一圈不闭合', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '断点测试');
  const full = runPoints();
  const split = 35;
  const points = full.map((point, index) => ({
    ...point,
    t: index < split
      ? point.t
      : new Date(Date.parse(point.t) + 60000).toISOString()
  }));

  const session = await startSession(api, user.token, 'run');
  await uploadPoints(api, user.token, session.id, points);
  const finish = await finishSession(api, user.token, session.id, points);

  assert.equal(finish.result, 'open');
  assert.ok(finish.reason.includes('未闭合'));
  assert.ok(finish.session.distanceM > 0);
  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.areaM2, 0);
  assert.equal((await listTerritories(api, user.token, 'run', bboxString())).territories.length, 0);
});

test('EXP-WORK-04 点位断点续传幂等：重复批次不重复入账', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '幂等上传');
  const points = runPoints().slice(0, 20);
  const session = await startSession(api, user.token, 'run');

  const first = await api.ok('POST', `/sessions/${session.id}/points`, {
    token: user.token,
    body: { startSeq: 0, points }
  });
  assert.equal(first.accepted, 20);
  assert.equal(first.nextSeq, 20);

  const duplicate = await api.ok('POST', `/sessions/${session.id}/points`, {
    token: user.token,
    body: { startSeq: 0, points }
  });
  assert.equal(duplicate.accepted, 0);
  assert.equal(duplicate.nextSeq, 20);

  const changed = points.map((point, index) => index === 0 ? { ...point, lat: point.lat + 0.001 } : point);
  const conflict = await api.raw('POST', `/sessions/${session.id}/points`, {
    token: user.token,
    body: { startSeq: 0, points: changed }
  });
  assert.equal(conflict.status, 400);
  assert.equal(conflict.body.error.code, 'LOCATION_INVALID');

  const jump = await api.raw('POST', `/sessions/${session.id}/points`, {
    token: user.token,
    body: { startSeq: 100, points }
  });
  assert.equal(jump.status, 400);
  assert.equal(jump.body.error.code, 'LOCATION_INVALID');
});

test('EXP-WORK-05 非法轨迹点被拒绝，避免画出错误领地', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '脏点测试');
  const points = runPoints();
  const session = await startSession(api, user.token, 'run');
  await uploadPoints(api, user.token, session.id, points.slice(0, 3));

  const cases = [
    { name: '纬度越界', point: { ...points[3], lat: 95 } },
    { name: '精度为负', point: { ...points[3], accuracy: -1 } },
    { name: '速度为负', point: { ...points[3], speed: -1 } },
    { name: '时间倒序', point: { ...points[3], t: points[0].t } }
  ];
  for (const item of cases) {
    const result = await api.raw('POST', `/sessions/${session.id}/points`, {
      token: user.token,
      body: { startSeq: 3, points: [item.point] }
    });
    assert.equal(result.status, 400, item.name);
    assert.equal(result.body.error.code, 'LOCATION_INVALID', item.name);
    assert.ok(result.body.error.message.length > 0, item.name);
  }

  const notArray = await api.raw('POST', `/sessions/${session.id}/points`, {
    token: user.token,
    body: { startSeq: 3, points: 'nope' }
  });
  assert.equal(notArray.status, 400);
  assert.equal(notArray.body.error.code, 'INVALID_ARGUMENT');
});

test('EXP-WORK-06 没回到起点附近就结束：保存运动，不新增领地', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '未闭合跑者');
  // 走三条边后停在离起点 200 m 的位置。
  const points = pointsFromCoords(
    polylineCoords([[0, 0], [300, 0], [300, 200], [0, 200]], 10),
    { closeLoop: false, speed: 3, dtMs: 1000 }
  );

  const session = await startSession(api, user.token, 'run');
  await uploadPoints(api, user.token, session.id, points);
  const finish = await finishSession(api, user.token, session.id, points);

  assert.equal(finish.result, 'open');
  assert.ok(finish.reason.includes('未闭合'));
  assert.ok(finish.session.distanceM > 600);
  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.areaM2, 0);
  assert.equal(me.layers.run.sessionCount, 1, '记录仍然保存');
  assert.equal(me.layers.run.closedCount, 0);
});
