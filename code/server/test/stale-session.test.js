import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, devLogin, startSession } from './helpers.js';

/**
 * 客户端被杀 / 手机没电，服务端会永久留着一场 status=active 的会话：
 * 之后每次 POST /sessions 都 409，结算一直停在「正在确认领地」。
 * 超过 STALE_ACTIVE_MS 的进行中会话要能自动按放弃处理。
 */
test('杀进程留下的进行中会话不会堵住下一场运动', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api, store } = env;
  const auth = await devLogin(api, '卡住的会话');

  const first = await startSession(api, auth.token, 'run');

  // 刚开的会话仍然算「还有一次运动没有结束」。
  const blocked = await api.raw('POST', '/sessions', {
    token: auth.token,
    body: { sport: 'run' }
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error.code, 'SESSION_ACTIVE');

  // 把开始时间推到 3 小时前（超过 STALE_ACTIVE_MS = 2 小时）。
  const stuck = store.getSession(first.id);
  stuck.startedAt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();

  const second = await startSession(api, auth.token, 'ride');
  assert.equal(second.sport, 'ride');

  // 旧会话收尾成「放弃」，不写账本、不留进行中状态。
  const closed = store.getSession(first.id);
  assert.equal(closed.status, 'finished');
  assert.equal(closed.result, 'rejected');
  assert.ok(closed.reason.includes('放弃'), '原因要写清楚是放弃，不是用户操作');
  assert.equal(store.activeSessionForUser(auth.user.id).id, second.id);
  assert.equal(store.listLedger(auth.user.id).length, 0, '放弃不应该写账本');
});
