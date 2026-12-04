/**
 * 体验流程 · 云端记录分页（EXP-REC-06）
 *
 * 2.0 P0 起记录支持云端分页，换机/重装后客户端可补齐历史记录。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  finishSession,
  loopPoints,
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

async function finishedSession(api, token) {
  const points = loopPoints({ width: 200, height: 150, spacing: 10 },
    { speed: 3, dtMs: 3330 });
  const session = await startSession(api, token, 'run');
  await uploadPoints(api, token, session.id, points);
  await finishSession(api, token, session.id, points);
  return session;
}

test('EXP-REC-06 记录分页：hasMore / nextBefore 翻页不重复，参数非法返回 400', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '云端分页');
  for (let index = 0; index < 3; index++) {
    await finishedSession(api, user.token);
    await new Promise((resolve) => setTimeout(resolve, 15));
  }

  const first = await api.ok('GET', '/sessions?limit=2', { token: user.token });
  assert.equal(first.sessions.length, 2);
  assert.equal(first.hasMore, true);
  assert.equal(typeof first.nextBefore, 'string');
  assert.equal(first.nextBefore, first.sessions[1].startedAt);
  assert.ok(Date.parse(first.sessions[0].startedAt) >= Date.parse(first.sessions[1].startedAt));

  const second = await api.ok(
    'GET', `/sessions?limit=2&before=${encodeURIComponent(first.nextBefore)}`,
    { token: user.token }
  );
  assert.equal(second.sessions.length, 1);
  assert.equal(second.hasMore, false);
  assert.equal(second.nextBefore, second.sessions[0].startedAt);
  assert.ok(!first.sessions.some((item) => item.id === second.sessions[0].id));

  const invalid = await api.raw('GET', '/sessions?before=not-a-time', { token: user.token });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'INVALID_ARGUMENT');
  const tooMany = await api.raw('GET', '/sessions?limit=201', { token: user.token });
  assert.equal(tooMany.status, 400);
  assert.equal(tooMany.body.error.code, 'INVALID_ARGUMENT');
});
