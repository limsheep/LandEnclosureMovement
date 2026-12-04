/**
 * 体验流程 · 个人头像（EXP-AVATAR-01 ~ EXP-AVATAR-05）
 *
 * 1.1.0 起「我的」可以从相册换头像；服务端存公开图片并提供 2 MB / 格式校验。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';

const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==';

async function withServer(t) {
  const env = await startServer();
  t.after(async () => {
    await env.close();
  });
  return env;
}

test('EXP-AVATAR-01 上传 PNG 头像：返回带缓存戳的 URL，公开可访问', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '头像测试');
  const uploaded = await api.ok('POST', '/me/avatar', {
    token: user.token,
    body: { data: PNG_1X1, mimeType: 'image/png' }
  });
  assert.equal(uploaded.user.id, user.user.id);
  assert.match(uploaded.user.avatarUrl, /\/v1\/avatars\/[0-9a-f-]{36}\.png\?v=\d+$/);

  const me = await api.ok('GET', '/me', { token: user.token });
  assert.equal(me.user.avatarUrl, uploaded.user.avatarUrl);

  // 头像是公开资源，不需要 Bearer token。
  const path = uploaded.user.avatarUrl.replace(/^https?:\/\/[^/]+/, '').replace('/v1', '');
  const image = await api.raw('GET', path);
  assert.equal(image.status, 200);
  assert.ok(image.text.length > 0);
});

test('EXP-AVATAR-02 头像校验：格式、base64、大小与内容魔数', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '头像校验');
  const tooBig = Buffer.alloc(2 * 1024 * 1024 + 1, 0x89).toString('base64');
  const cases = [
    ['缺少 data', { mimeType: 'image/png' }],
    ['缺少 mimeType', { data: PNG_1X1 }],
    ['不支持的格式', { data: PNG_1X1, mimeType: 'image/gif' }],
    ['不是 base64', { data: '!!!!', mimeType: 'image/png' }],
    ['数据太短', { data: 'AAAA', mimeType: 'image/png' }],
    ['内容与类型不符', { data: 'A'.repeat(64), mimeType: 'image/png' }],
    ['超过 2 MB', { data: tooBig, mimeType: 'image/png' }]
  ];
  for (const [label, body] of cases) {
    const result = await api.raw('POST', '/me/avatar', { token: user.token, body });
    assert.equal(result.status, 400, label);
    assert.equal(result.body.error.code, 'INVALID_ARGUMENT', label);
    assert.ok(result.body.error.message.length > 0, label);
  }
});

test('EXP-AVATAR-03 重复上传会更新 URL，旧文件不再被引用', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '头像更新');
  const first = await api.ok('POST', '/me/avatar', {
    token: user.token,
    body: { data: PNG_1X1, mimeType: 'image/png' }
  });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await api.ok('POST', '/me/avatar', {
    token: user.token,
    body: { data: PNG_1X1, mimeType: 'image/png' }
  });
  assert.notEqual(first.user.avatarUrl, second.user.avatarUrl);
  const me = await api.ok('GET', '/me', { token: user.token });
  assert.equal(me.user.avatarUrl, second.user.avatarUrl);
});

test('EXP-AVATAR-04 非法头像文件名返回 404，不做路径穿越', async (t) => {
  const { api } = await withServer(t);
  for (const name of ['missing.png', 'not-a-uuid.png', '..%2Fdb.json', '%2E%2E%2Fdb.json']) {
    const result = await api.raw('GET', `/avatars/${name}`);
    assert.equal(result.status, 404, name);
  }
});

test('EXP-AVATAR-05 注销账号后头像文件被清理', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '头像注销');
  const uploaded = await api.ok('POST', '/me/avatar', {
    token: user.token,
    body: { data: PNG_1X1, mimeType: 'image/png' }
  });
  const path = uploaded.user.avatarUrl.replace(/^https?:\/\/[^/]+/, '').replace('/v1', '');
  assert.equal((await api.raw('GET', path)).status, 200);

  await api.ok('DELETE', '/me', { token: user.token });
  assert.equal((await api.raw('GET', path)).status, 404);
});
