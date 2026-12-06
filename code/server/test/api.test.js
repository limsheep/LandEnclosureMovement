import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/errors.js';
import { startTestServer, devLogin } from './helpers.js';

function assertErrorShape(result, status, code) {
  assert.equal(result.status, status);
  assert.equal(typeof result.body, 'object');
  assert.deepEqual(Object.keys(result.body), ['error']);
  assert.equal(result.body.error.code, code);
  assert.equal(typeof result.body.error.message, 'string');
  assert.ok(result.body.error.message.length > 0);
}

test('认证、/me 与昵称修改', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;

  const health = await api.raw('GET', '/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { ok: true });

  assertErrorShape(await api.raw('GET', '/me'), 401, 'UNAUTHORIZED');

  const auth = await devLogin(api, '测试用户');
  assert.equal(auth.user.nickname, '测试用户');
  assert.equal(auth.user.shortCode.length, 6);
  assert.match(auth.user.shortCode, /^[A-Z0-9]{6}$/);
  assert.equal(typeof auth.token, 'string');
  assert.ok(auth.token.length >= 32);

  const me = await api.ok('GET', '/me', { token: auth.token });
  assert.equal(me.user.id, auth.user.id);
  assert.deepEqual(Object.keys(me.layers).sort(), ['ride', 'run', 'walk']);
  assert.equal(me.layers.run.areaM2, 0);
  assert.equal(me.layers.run.territoryCount, 0);
  assert.equal(me.city, null);

  assertErrorShape(
    await api.raw('PATCH', '/me', { token: auth.token, body: { nickname: '甲' } }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('PATCH', '/me', { token: auth.token, body: { nickname: 'x'.repeat(17) } }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('PATCH', '/me', { token: auth.token, body: {} }),
    400,
    'INVALID_ARGUMENT'
  );

  const patched = await api.ok('PATCH', '/me', {
    token: auth.token,
    body: { nickname: '新昵称' }
  });
  assert.equal(patched.user.nickname, '新昵称');

  // HarmonyOS 别名：POST /me/nickname 与 PATCH /me 行为一致。
  const aliasPatched = await api.ok('POST', '/me/nickname', {
    token: auth.token,
    body: { nickname: '别名昵称' }
  });
  assert.equal(aliasPatched.user.nickname, '别名昵称');
  assertErrorShape(
    await api.raw('POST', '/me/nickname', {
      token: auth.token,
      body: { nickname: '短' }
    }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('POST', '/me/nickname', {
      token: auth.token,
      body: { nickname: 'x'.repeat(17) }
    }),
    400,
    'INVALID_ARGUMENT'
  );

  const logout = await api.raw('POST', '/auth/logout', { token: auth.token });
  assert.equal(logout.status, 204);
  assertErrorShape(await api.raw('GET', '/me', { token: auth.token }), 401, 'UNAUTHORIZED');
});

test('华为登录：code 与 idToken 至少一个、校验失败拒绝、sub 稳定', async (t) => {
  const huaweiAuth = {
    async authenticate(input) {
      if (input.idToken !== 'signed-test-token') {
        throw new ApiError(401, 'AUTH_FAILED', '华为账号校验没有通过');
      }
      return { openId: 'huawei:huawei-open-id-001' };
    }
  };
  const env = await startTestServer({ huaweiAuth });
  t.after(() => env.close());
  const { api } = env;

  assertErrorShape(
    await api.raw('POST', '/auth/huawei', { body: { code: '' } }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('POST', '/auth/huawei', { body: {} }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('POST', '/auth/huawei', { body: { code: 'code-1', idToken: 123 } }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('POST', '/auth/huawei', { body: { code: 123 } }),
    400,
    'INVALID_ARGUMENT'
  );

  // 客户端在拿不到授权码时只带 idToken，也要能登录。
  const byIdToken = await api.ok('POST', '/auth/huawei', {
    body: { idToken: 'signed-test-token', nickname: '华为跑者' }
  });
  assert.equal(byIdToken.user.nickname, '华为跑者');

  // 没有验签通过的 idToken，不再走 code 摘要兜底。
  assertErrorShape(
    await api.raw('POST', '/auth/huawei', { body: { code: 'code-1' } }),
    401,
    'AUTH_FAILED'
  );
  assertErrorShape(
    await api.raw('POST', '/auth/huawei', { body: { code: 'x', idToken: 'bad-token' } }),
    401,
    'AUTH_FAILED'
  );

  const first = await api.ok('POST', '/auth/huawei', {
    body: { code: 'code-1', idToken: 'signed-test-token', nickname: '华为跑者' }
  });
  const second = await api.ok('POST', '/auth/huawei', {
    body: { code: 'code-2', idToken: 'signed-test-token', nickname: '换个昵称' }
  });

  assert.equal(first.user.id, second.user.id);
  assert.equal(second.user.nickname, '华为跑者');
  assert.notEqual(first.token, second.token);

  const me = await api.ok('GET', '/me', { token: second.token });
  assert.equal(me.user.id, first.user.id);
});

test('会话与参数错误：409 / 403 / 404 / 400 的稳定错误体', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const alice = await devLogin(api, '爱丽丝');
  const bob = await devLogin(api, '鲍勃');

  assertErrorShape(
    await api.raw('POST', '/sessions', { token: alice.token, body: { sport: 'swim' } }),
    400,
    'INVALID_ARGUMENT'
  );

  const { session } = await api.ok('POST', '/sessions', {
    token: alice.token,
    body: { sport: 'run' }
  });
  assert.equal(session.status, 'active');
  assert.equal(session.result, 'pending');

  assertErrorShape(
    await api.raw('POST', '/sessions', { token: alice.token, body: { sport: 'ride' } }),
    409,
    'SESSION_ACTIVE'
  );

  assertErrorShape(
    await api.raw('GET', `/sessions/${session.id}`, { token: bob.token }),
    403,
    'FORBIDDEN'
  );
  assertErrorShape(
    await api.raw('POST', `/sessions/${session.id}/finish`, { token: bob.token }),
    403,
    'FORBIDDEN'
  );
  assertErrorShape(
    await api.raw('GET', '/sessions/not-exist', { token: alice.token }),
    404,
    'NOT_FOUND'
  );
  assertErrorShape(
    await api.raw('DELETE', '/territories/not-exist', { token: alice.token }),
    404,
    'NOT_FOUND'
  );
  assertErrorShape(
    await api.raw('POST', `/notifications/not-exist/read`, { token: alice.token }),
    404,
    'NOT_FOUND'
  );

  assertErrorShape(
    await api.raw('GET', '/territories?sport=run&zoom=15', { token: alice.token }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('GET', '/territories?sport=swim&bbox=120,30,121,31&zoom=15', {
      token: alice.token
    }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('GET', '/territories?sport=run&bbox=120,30,121,31&zoom=99', {
      token: alice.token
    }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('GET', '/leaderboard?sport=run&scope=world', { token: alice.token }),
    400,
    'INVALID_ARGUMENT'
  );
  assertErrorShape(
    await api.raw('GET', '/leaderboard?sport=swim&scope=city', { token: alice.token }),
    400,
    'INVALID_ARGUMENT'
  );
});
