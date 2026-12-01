/**
 * 体验流程 · 开始运动（EXP-START-01 ~ EXP-START-05）
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  bboxString,
  finishSession,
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

test('EXP-START-01 开始运动：返回进行中的会话，客户端据此进入运动中页面', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '开始测试');
  const session = await startSession(api, user.token, 'run');

  assert.match(session.id, /^[0-9a-f-]{36}$/);
  assert.equal(session.sport, 'run');
  assert.equal(session.status, 'active');
  assert.equal(session.result, 'pending');
  assert.equal(session.endedAt, null);
  assert.ok(Date.parse(session.startedAt) > 0);

  const list = await api.ok('GET', '/sessions', { token: user.token });
  assert.equal(list.sessions.length, 1);
  assert.equal(list.sessions[0].id, session.id);

  const me = await api.ok('GET', '/me', { token: user.token });
  assert.equal(me.layers.run.sessionCount, 0, '进行中的运动不计入已完成次数');
});

test('EXP-START-02 同一账号同时只能有一场运动', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '并发开始');
  await startSession(api, user.token, 'run');

  const conflict = await api.raw('POST', '/sessions', {
    token: user.token,
    body: { sport: 'run' }
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error.code, 'SESSION_ACTIVE');
  assert.equal(conflict.body.error.message, '还有一次运动没有结束');

  // 结束这一场之后才能开下一场。
  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const list = await api.ok('GET', '/sessions', { token: user.token });
  await uploadPoints(api, user.token, list.sessions[0].id, points);
  await finishSession(api, user.token, list.sessions[0].id, points);
  const next = await startSession(api, user.token, 'walk');
  assert.equal(next.status, 'active');
  assert.equal(next.sport, 'walk');
});

test('EXP-START-03 运动类型在开始时确定，结束前不能换层', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '锁定运动层');
  const session = await startSession(api, user.token, 'run');

  const switchAttempt = await api.raw('POST', '/sessions', {
    token: user.token,
    body: { sport: 'ride' }
  });
  assert.equal(switchAttempt.status, 409);
  assert.equal(switchAttempt.body.error.code, 'SESSION_ACTIVE');

  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  await uploadPoints(api, user.token, session.id, points);
  await finishSession(api, user.token, session.id, points);

  const afterFinish = await api.raw('POST', `/sessions/${session.id}/points`, {
    token: user.token,
    body: { startSeq: points.length, points: [] }
  });
  assert.equal(afterFinish.status, 400);
  assert.ok(afterFinish.body.error.message.includes('已经结束'));

  const pauseAfterFinish = await api.raw('POST', `/sessions/${session.id}/pause`, {
    token: user.token
  });
  assert.equal(pauseAfterFinish.status, 400);
});

test('EXP-START-04 非法运动层被拒绝', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '非法运动层');
  const result = await api.raw('POST', '/sessions', {
    token: user.token,
    body: { sport: 'swim' }
  });
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, 'INVALID_ARGUMENT');
  assert.ok(result.body.error.message.includes('run'));
});

test('EXP-START-05 未登录不能开始运动，也不能看地图', async (t) => {
  const { api } = await withServer(t);
  for (const request of [
    ['POST', '/sessions', { sport: 'run' }],
    ['GET', '/me', undefined],
    ['GET', `/territories?sport=run&bbox=${bboxString()}&zoom=13`, undefined]
  ]) {
    const result = await api.raw(request[0], request[1], {
      body: request[2]
    });
    assert.equal(result.status, 401, `${request[0]} ${request[1]}`);
    assert.equal(result.body.error.code, 'UNAUTHORIZED');
    assert.ok(result.body.error.message.length > 0);
  }

  const badToken = await api.raw('GET', '/me', { token: 'not-a-token' });
  assert.equal(badToken.status, 401);
  assert.equal(badToken.body.error.code, 'UNAUTHORIZED');
});
