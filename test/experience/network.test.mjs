/**
 * 体验流程 · 网络与错误（EXP-NET-01 ~ EXP-NET-08）
 *
 * 客户端直接展示服务端错误码或按 NETWORK / UNAUTHORIZED 分支处理，
 * 所以这些契约也属于体验质量。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../code/server/src/errors.js';
import { login, startServer } from '../lib/server.mjs';
import {
  assertAreaClose,
  finishSession,
  getMe,
  loopPoints,
  runSession,
  startSession,
  uploadPoints
} from '../lib/track.mjs';

async function withServer(t, options = {}) {
  const env = await startServer(options);
  t.after(async () => {
    await env.close();
  });
  return env;
}

function slowLoop(options = { width: 200, height: 150, spacing: 10 }) {
  return loopPoints(options, { speed: 3, dtMs: 3330 });
}

test('EXP-NET-01 网络恢复后重复提交结算：并发也只发放一次', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '并发补传');
  const points = slowLoop();
  const session = await startSession(api, user.token, 'run');
  await uploadPoints(api, user.token, session.id, points);

  const responses = await Promise.all([
    finishSession(api, user.token, session.id, points),
    finishSession(api, user.token, session.id, points),
    finishSession(api, user.token, session.id, points)
  ]);
  for (const response of responses) {
    assert.equal(response.result, 'granted');
    assertAreaClose(response.grantedAreaM2, responses[0].grantedAreaM2, 0.0001);
    assert.equal(response.netGainM2, responses[0].netGainM2);
  }
  const me = await getMe(api, user.token);
  assertAreaClose(me.layers.run.areaM2, responses[0].grantedAreaM2, 0.001);
  assert.equal(me.layers.run.territoryCount, 1);
});

test('EXP-NET-02 登录态失效：401 UNAUTHORIZED 且文案可直接提示', async (t) => {
  const { api } = await withServer(t);
  const noToken = await api.raw('GET', '/me');
  assert.equal(noToken.status, 401);
  assert.equal(noToken.body.error.code, 'UNAUTHORIZED');
  assert.ok(noToken.body.error.message.length > 0);

  const badToken = await api.raw('GET', '/me', { token: 'stale-token' });
  assert.equal(badToken.status, 401);
  assert.equal(badToken.body.error.code, 'UNAUTHORIZED');

  const user = await login(api, '退出后失效');
  await api.ok('POST', '/auth/logout', { token: user.token });
  const afterLogout = await api.raw('GET', '/me', { token: user.token });
  assert.equal(afterLogout.status, 401);
});

test('EXP-NET-03 所有错误都是 { error: { code, message } } 结构', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '错误结构');
  const other = await login(api, '错误结构二');
  await runSession(api, other.token, 'run', slowLoop());
  const map = await api.ok('GET', '/territories?sport=run&bbox=120,30,121,31&zoom=13', {
    token: user.token
  });
  const otherTerritoryId = map.territories[0].id;

  await startSession(api, user.token, 'run');
  const results = [
    await api.raw('POST', '/sessions', { token: user.token, body: { sport: 'swim' } }),
    await api.raw('GET', '/me'),
    await api.raw('DELETE', `/territories/${otherTerritoryId}`, { token: user.token }),
    await api.raw('GET', '/sessions/not-a-session', { token: user.token }),
    await api.raw('POST', '/sessions', { token: user.token, body: { sport: 'run' } }),
    await api.raw('GET', '/v1/not-a-route', { token: user.token })
  ];
  for (const result of results) {
    assert.ok(result.status >= 400, JSON.stringify(result.body));
    assert.equal(typeof result.body, 'object');
    assert.equal(typeof result.body.error, 'object');
    assert.equal(typeof result.body.error.code, 'string');
    assert.equal(typeof result.body.error.message, 'string');
    assert.ok(result.body.error.message.length > 0);
  }
});

test('EXP-NET-04 稳定错误码覆盖 API 契约里的全部业务场景', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '错误码');
  const session = await startSession(api, user.token, 'run');
  const codes = {};

  const badPoint = await api.raw('POST', `/sessions/${session.id}/points`, {
    token: user.token,
    body: { startSeq: 0, points: [{ seq: 0, lat: 95, lng: 120, accuracy: 5, speed: 1, t: new Date().toISOString() }] }
  });
  codes[badPoint.body.error.code] = badPoint.status;

  const badSport = await api.raw('POST', '/sessions', { token: user.token, body: { sport: 'x' } });
  codes[badSport.body.error.code] = badSport.status;

  const unauthorized = await api.raw('GET', '/me');
  codes[unauthorized.body.error.code] = unauthorized.status;

  const other = await login(api, '别人的会话');
  const otherSession = await startSession(api, other.token, 'run');
  const forbidden = await api.raw('GET', `/sessions/${otherSession.id}`, { token: user.token });
  codes[forbidden.body.error.code] = forbidden.status;

  const notFound = await api.raw('GET', '/territories/nope', { token: user.token });
  codes[notFound.body.error.code] = notFound.status;

  // 已有一场进行中，再开一场。
  const active = await api.raw('POST', '/sessions', { token: user.token, body: { sport: 'walk' } });
  codes[active.body.error.code] = active.status;

  assert.equal(codes.LOCATION_INVALID, 400);
  assert.equal(codes.INVALID_ARGUMENT, 400);
  assert.equal(codes.UNAUTHORIZED, 401);
  assert.equal(codes.FORBIDDEN, 403);
  assert.equal(codes.NOT_FOUND, 404);
  assert.equal(codes.SESSION_ACTIVE, 409);
});

test('EXP-NET-05 未知路由与错误方法也返回 JSON 错误体', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '路由测试');

  const unknown = await api.raw('GET', '/nope', { token: user.token });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error.code, 'NOT_FOUND');

  const wrongMethod = await api.raw('PUT', '/me', { token: user.token, body: { nickname: 'x' } });
  assert.equal(wrongMethod.status, 404);
  assert.equal(typeof wrongMethod.body.error.code, 'string');

  const wrongHealth = await api.raw('POST', '/health', { token: user.token });
  assert.equal(wrongHealth.status, 404);
  assert.equal(typeof wrongHealth.body.error.code, 'string');
});

test('EXP-NET-06 请求体 JSON 格式错误返回 INVALID_ARGUMENT', async (t) => {
  const { api } = await withServer(t);
  const result = await api.raw('POST', '/auth/dev', {
    rawBody: '{"nickname": ',
    headers: { 'content-type': 'application/json' }
  });
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, 'INVALID_ARGUMENT');
  assert.ok(result.body.error.message.includes('JSON'));
});

test('EXP-NET-07 华为校验服务不可用时返回 503 AUTH_UNAVAILABLE', async (t) => {
  const { api } = await withServer(t, {
    huaweiAuth: {
      authenticate: async () => {
        throw new ApiError(503, 'AUTH_UNAVAILABLE', '华为账号校验服务暂时不可用');
      }
    }
  });
  const result = await api.raw('POST', '/auth/huawei', {
    body: { code: 'code', idToken: 'token' }
  });
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'AUTH_UNAVAILABLE');
});

test('EXP-NET-08 视野与列表参数非法时返回明确的 400', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '参数检查');
  const cases = [
    '/territories?sport=run&zoom=13',
    '/territories?sport=run&bbox=1,2,3&zoom=13',
    '/territories?sport=run&bbox=121,30,120,31&zoom=13',
    '/territories?sport=run&bbox=120,30,121,31',
    '/territories?sport=run&bbox=120,30,121,31&zoom=25',
    '/sessions?limit=0',
    '/ledger?limit=501',
    '/notifications?limit=abc'
  ];
  for (const path of cases) {
    const result = await api.raw('GET', path, { token: user.token });
    assert.equal(result.status, 400, path);
    assert.equal(result.body.error.code, 'INVALID_ARGUMENT', path);
  }
});
