import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, devLogin, startSession } from './helpers.js';

/**
 * 定位没开 / 一直待在原地时，一场运动可能一个点都没有。
 * 这种情况不能算「时长太短」或「没合上」——用户会以为是自己跑法不对。
 */
test('一个位置点都没有时说清楚是没拿到定位', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api, store } = env;
  const auth = await devLogin(api, '没定位');

  const session = await startSession(api, auth.token, 'run');
  const result = await api.ok('POST', `/sessions/${session.id}/finish`, {
    token: auth.token,
    body: { points: [] }
  });

  assert.equal(result.result, 'rejected');
  assert.ok(result.reason.includes('没有记录到位置'), '原因要说没记录到位置');
  assert.ok(result.reason.includes('定位'), '并且点出跟定位有关');
  assert.equal(result.session.status, 'finished');
  assert.equal(store.getSession(session.id).status, 'finished');
  assert.equal(store.activeSessionForUser(auth.user.id), null);
});

test('只拿到一个定位点时也不能说成「时间太短」', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api, store } = env;
  const auth = await devLogin(api, '一个点');

  const session = await startSession(api, auth.token, 'run');
  const result = await api.ok('POST', `/sessions/${session.id}/finish`, {
    token: auth.token,
    body: {
      points: [
        {
          seq: 0,
          lat: 30.274,
          lng: 120.155,
          t: new Date().toISOString(),
          accuracy: 8,
          speed: 0
        }
      ]
    }
  });

  assert.equal(result.result, 'rejected', '一个点应为拒收，而不是 too_short');
  assert.ok(result.reason.includes('没有记录到位置'));
  assert.equal(store.getSession(session.id).status, 'finished');
});
