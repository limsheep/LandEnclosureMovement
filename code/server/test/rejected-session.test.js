import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, devLogin, startSession } from './helpers.js';

/**
 * 结束一次运动时如果送来的是坏 payload（4xx），服务端必须把这场会话收尾。
 * 留着 status=active 会让之后每次 POST /sessions 都 409，
 * 客户端结算永远停在「正在确认领地」——今天真机就是这么卡住的。
 */
test('结算被 4xx 拒掉时，会话不会一直挂在 active', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api, store } = env;
  const auth = await devLogin(api, '坏轨迹');

  const session = await startSession(api, auth.token, 'run');

  const bad = await api.raw('POST', `/sessions/${session.id}/finish`, {
    token: auth.token,
    body: { points: 'not-an-array' }
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'INVALID_ARGUMENT');

  const closed = store.getSession(session.id);
  assert.equal(closed.status, 'finished', '坏 payload 之后不能继续留在 active');
  assert.equal(closed.result, 'rejected');
  assert.equal(store.activeSessionForUser(auth.user.id), null);

  // 下一场能正常开始，不再被 SESSION_ACTIVE 挡住。
  const next = await startSession(api, auth.token, 'ride');
  assert.equal(next.sport, 'ride');
});
