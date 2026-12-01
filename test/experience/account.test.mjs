/**
 * 体验流程 · 账号（EXP-AUTH-01 ~ EXP-AUTH-08）
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../../code/server/src/errors.js';
import { login, startServer } from '../lib/server.mjs';
import {
  assertAreaClose,
  bboxString,
  getMe,
  listTerritories,
  loopPoints,
  runSession
} from '../lib/track.mjs';

async function withServer(t, options = {}) {
  const env = await startServer(options);
  t.after(async () => {
    await env.close();
  });
  return env;
}

function slowLoop(options = { width: 300, height: 200, spacing: 10 }) {
  return loopPoints(options, { speed: 3, dtMs: 3330 });
}

test('EXP-AUTH-01 开发登录建号：昵称、短号与 token 可用于后续请求', async (t) => {
  const { api } = await withServer(t);
  const auth = await login(api, '林晓');
  assert.match(auth.token, /^[0-9a-f]{64}$/);
  assert.equal(auth.user.nickname, '林晓');
  assert.match(auth.user.shortCode, /^[A-Z0-9]{6}$/);
  assert.equal(auth.user.avatarUrl, null);
  assert.ok(Date.parse(auth.user.createdAt) > 0);

  const me = await getMe(api, auth.token);
  assert.equal(me.user.id, auth.user.id);
  assert.equal(me.user.shortCode, auth.user.shortCode, '短号创建后不变');
});

test('EXP-AUTH-02 华为登录缺少 code 时返回 400', async (t) => {
  const { api } = await withServer(t);
  const result = await api.raw('POST', '/auth/huawei', { body: {} });
  assert.equal(result.status, 400);
  assert.equal(result.body.error.code, 'INVALID_ARGUMENT');
  assert.ok(result.body.error.message.includes('code'));
});

test('EXP-AUTH-03 华为登录验签失败返回 401 AUTH_FAILED', async (t) => {
  const { api } = await withServer(t, {
    huaweiAuth: {
      authenticate: async () => {
        throw new ApiError(401, 'AUTH_FAILED', '华为账号校验没有通过');
      }
    }
  });
  const result = await api.raw('POST', '/auth/huawei', {
    body: { code: 'bad-code', idToken: 'bad-token' }
  });
  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, 'AUTH_FAILED');
  assert.equal(result.body.error.message, '华为账号校验没有通过');
});

test('EXP-AUTH-04 昵称 2–16 个字符，保存前去除首尾空格', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '初始昵称');

  for (const bad of ['', '阿', '跑'.repeat(17)]) {
    const result = await api.raw('PATCH', '/me', {
      token: user.token,
      body: { nickname: bad }
    });
    assert.equal(result.status, 400, `昵称长度 ${bad.length} 应被拒绝`);
    assert.equal(result.body.error.code, 'INVALID_ARGUMENT');
  }

  const trimmed = await api.ok('PATCH', '/me', {
    token: user.token,
    body: { nickname: '  阿明  ' }
  });
  assert.equal(trimmed.user.nickname, '阿明');

  // HarmonyOS 没有 PATCH，客户端走 POST /me/nickname，两者行为一致。
  const viaPost = await api.ok('POST', '/me/nickname', {
    token: user.token,
    body: { nickname: '跑'.repeat(16) }
  });
  assert.equal(viaPost.user.nickname, '跑'.repeat(16));
  const me = await getMe(api, user.token);
  assert.equal(me.user.nickname, '跑'.repeat(16));
});

test('EXP-AUTH-05 退出登录后 token 立即失效', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '退出测试');
  const logout = await api.raw('POST', '/auth/logout', { token: user.token });
  assert.equal(logout.status, 204);

  const me = await api.raw('GET', '/me', { token: user.token });
  assert.equal(me.status, 401);
  assert.equal(me.body.error.code, 'UNAUTHORIZED');
});

test('EXP-AUTH-06 注销账号：领地变无主、记录/账本/通知/榜单成绩清除', async (t) => {
  const { api, store } = await withServer(t);
  const alice = await login(api, '要注销的阿甲');
  const bob = await login(api, '留下来的阿乙');

  await runSession(api, alice.token, 'run', slowLoop());
  await runSession(api, bob.token, 'run', slowLoop({
    x0: 200, y0: 0, width: 200, height: 200, spacing: 10
  }));

  const aliceId = alice.user.id;
  const aliceTerritoriesBefore = store.territoriesForUser(aliceId).length;
  assert.ok(aliceTerritoriesBefore > 0);
  assert.ok(store.listNotifications(aliceId).length > 0);
  assert.ok(store.listLedger(aliceId).length > 0);

  const deleted = await api.raw('DELETE', '/me', { token: alice.token });
  assert.equal(deleted.status, 204);

  assert.equal(store.getUser(aliceId), null);
  assert.equal(store.territoriesForUser(aliceId).length, 0);
  assert.equal(store.listNotifications(aliceId).length, 0);
  assert.equal(store.listLedger(aliceId).length, 0);
  assert.equal(Object.values(store.db.sessions).filter((item) => item.userId === aliceId).length, 0);

  const expired = await api.raw('GET', '/me', { token: alice.token });
  assert.equal(expired.status, 401);

  // 腾出的范围不退回给别人，阿乙的领地与面积不变。
  const bobMe = await getMe(api, bob.token);
  assertAreaClose(bobMe.layers.run.areaM2, 40000, 0.03);
  const map = await listTerritories(api, bob.token, 'run', bboxString());
  assert.equal(map.territories.length, 1);
  assert.equal(map.territories[0].owner.id, bob.user.id);

  const board = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: bob.token
  });
  assert.ok(!board.entries.some((entry) => entry.user.id === aliceId));
  assert.ok(!board.me || board.me.user.id !== aliceId);
});

test('EXP-AUTH-07 /me 恒返回三层摘要，便于“我的”一次渲染', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '结构检查');
  const me = await getMe(api, user.token);
  assert.deepEqual(Object.keys(me.layers).sort(), ['ride', 'run', 'walk']);
  for (const sport of ['run', 'ride', 'walk']) {
    const layer = me.layers[sport];
    assert.equal(layer.sport, sport);
    for (const key of [
      'areaM2', 'territoryCount', 'gainedTotalM2', 'lostTotalM2',
      'sessionCount', 'closedCount', 'distanceM', 'durationS'
    ]) {
      assert.equal(typeof layer[key], 'number', `${sport}.${key}`);
    }
  }
  assert.equal(me.city, null);
});

test('EXP-AUTH-08 生产构建关闭开发登录', async (t) => {
  const { api } = await withServer(t, { allowDevAuth: false });
  const result = await api.raw('POST', '/auth/dev', { body: { nickname: '不该成功' } });
  assert.equal(result.status, 404);
  assert.equal(result.body.error.code, 'NOT_FOUND');
});
