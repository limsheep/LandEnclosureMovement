import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestServer, devLogin } from './helpers.js';

// 1x1 transparent PNG.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n1cAAAAASUVORK5CYII=';
const JPEG_MAGIC = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46,
  0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);

test('头像上传、公开读取、校验与注销清理', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'le-avatar-'));
  const env = await startTestServer({
    filePath: path.join(dir, 'db.json'),
    avatarDir: path.join(dir, 'avatars')
  });
  t.after(async () => {
    await env.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const { api } = env;
  const auth = await devLogin(api, '头像测试');

  const uploaded = await api.ok('POST', '/me/avatar', {
    token: auth.token,
    body: { data: PNG_BASE64, mimeType: 'image/png' }
  });
  assert.equal(typeof uploaded.user.avatarUrl, 'string');
  assert.match(uploaded.user.avatarUrl, /\/v1\/avatars\/[0-9a-f-]{36}\.png\?v=\d+$/);

  const image = await fetch(uploaded.user.avatarUrl);
  assert.equal(image.status, 200);
  assert.match(image.headers.get('content-type') ?? '', /^image\/png/);
  const bytes = Buffer.from(await image.arrayBuffer());
  assert.deepEqual(bytes, Buffer.from(PNG_BASE64, 'base64'));

  const me = await api.ok('GET', '/me', { token: auth.token });
  assert.equal(me.user.avatarUrl, uploaded.user.avatarUrl);

  // 换 jpg 时旧 png 应被清掉。
  const jpeg = await api.ok('POST', '/me/avatar', {
    token: auth.token,
    body: { data: JPEG_MAGIC.toString('base64'), mimeType: 'image/jpeg' }
  });
  assert.match(jpeg.user.avatarUrl, /\.jpg\?v=/);
  const oldImage = await fetch(uploaded.user.avatarUrl);
  assert.equal(oldImage.status, 404);

  // 非法类型、错误 magic、超限都拒绝。
  assert.equal((await api.raw('POST', '/me/avatar', {
    token: auth.token,
    body: { data: PNG_BASE64, mimeType: 'image/gif' }
  })).status, 400);
  assert.equal((await api.raw('POST', '/me/avatar', {
    token: auth.token,
    body: { data: Buffer.from('x'.repeat(32)).toString('base64'), mimeType: 'image/png' }
  })).status, 400);
  const tooBig = Buffer.alloc(2 * 1024 * 1024 + 1, 0xFF).toString('base64');
  assert.equal((await api.raw('POST', '/me/avatar', {
    token: auth.token,
    body: { data: tooBig, mimeType: 'image/jpeg' }
  })).status, 400);

  const deleted = await api.raw('DELETE', '/me', { token: auth.token });
  assert.equal(deleted.status, 204);
  const afterDelete = await fetch(jpeg.user.avatarUrl);
  assert.equal(afterDelete.status, 404);
});
