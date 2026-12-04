import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestServer, devLogin } from './helpers.js';

test('版本接口返回 version.json 与 changelog', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const version = await env.api.ok('GET', '/version');
  assert.match(version.versionName, /^\d+\.\d+\.\d+$/);
  assert.ok(version.versionCode > 0);
  assert.ok(Array.isArray(version.changelog));
  assert.ok(version.changelog.length > 0);
});

test('反馈提交、管理员列表/详情/状态与备注、鉴权', async (t) => {
  const adminToken = 'test-admin-token';
  const env = await startTestServer({ adminToken });
  t.after(() => env.close());
  const auth = await devLogin(env.api, '反馈测试');

  const created = await env.api.ok('POST', '/feedback', {
    token: auth.token,
    body: {
      type: 'issue',
      category: 'location',
      content: '定位一直停在景明公寓，打车到美景西路也没有更新。',
      contact: 'tester@example.com',
      appVersion: '1.1.0',
      versionCode: 1001000,
      platform: 'HarmonyOS',
      deviceModel: 'Test Phone',
      osVersion: 'HarmonyOS 7',
      logText: '[INFO] location\n[WARN] stale fix'
    }
  });
  assert.equal(created.feedback.status, 'new');
  const id = created.feedback.id;

  // 未带令牌 / 错误令牌都拒绝。
  assert.equal((await env.api.raw('GET', '/admin/feedback')).status, 401);
  assert.equal((await env.api.raw('GET', '/admin/feedback', {
    headers: { 'x-admin-token': 'wrong' }
  })).status, 401);

  const stats = await env.api.ok('GET', '/admin/stats', {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(stats.total, 1);
  assert.equal(stats.byStatus.new, 1);
  assert.equal(stats.byType.issue, 1);

  const list = await env.api.ok('GET', '/admin/feedback?status=new&q=定位', {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(list.total, 1);
  assert.equal(list.items[0].id, id);
  assert.equal(list.items[0].logText, undefined, '列表不应返回大段日志');

  const detail = await env.api.ok('GET', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(detail.feedback.contact, 'tester@example.com');
  assert.match(detail.feedback.logText, /stale fix/);

  const updated = await env.api.ok('PATCH', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': adminToken },
    body: {
      status: 'resolved',
      reply: '已定位为定位缓存未刷新，1.1.4 会修复，感谢反馈。',
      adminNote: '已复现，转定位刷新修复'
    }
  });
  assert.equal(updated.feedback.status, 'resolved');
  assert.equal(updated.feedback.adminNote, '已复现，转定位刷新修复');
  assert.match(updated.feedback.reply, /1\.1\.4/);
  assert.ok(updated.feedback.history.length >= 3);

  const mine = await env.api.ok('GET', '/me/feedback', { token: auth.token });
  assert.equal(mine.items.length, 1);
  assert.equal(mine.items[0].status, 'resolved');
  assert.match(mine.items[0].reply, /1\.1\.4/);
  assert.equal(mine.items[0].hasLogs, true);

  const mineDetail = await env.api.ok('GET', `/me/feedback/${id}`, { token: auth.token });
  assert.match(mineDetail.feedback.reply, /1\.1\.4/);
  assert.equal(mineDetail.feedback.adminNote, undefined);
  assert.equal(mineDetail.feedback.logText, undefined);
  assert.ok(mineDetail.feedback.history.length >= 3);

  const other = await devLogin(env.api, '另一个用户');
  assert.equal((await env.api.raw('GET', `/me/feedback/${id}`, {
    token: other.token
  })).status, 404);
  assert.equal((await env.api.raw('GET', '/me/feedback', {
    token: other.token
  })).body.items.length, 0);

  assert.equal((await env.api.raw('DELETE', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': adminToken }
  })).status, 204);
  assert.equal((await env.api.raw('GET', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': adminToken }
  })).status, 404);
});

test('反馈参数校验与后台未配置', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const auth = await devLogin(env.api, '反馈校验');

  assert.equal((await env.api.raw('POST', '/feedback', {
    token: auth.token,
    body: { type: 'issue', content: '太短' }
  })).status, 400);
  assert.equal((await env.api.raw('POST', '/feedback', {
    token: auth.token,
    body: { type: 'other', content: '这是一条足够长的反馈内容' }
  })).status, 400);
  assert.equal((await env.api.raw('GET', '/admin/stats')).status, 404);
});

test('反馈截图：上传、管理员查看、校验与删除清理', async (t) => {
  const adminToken = 'test-admin-token';
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'le-fb-'));
  const env = await startTestServer({ adminToken, avatarDir: path.join(work, 'avatars') });
  t.after(async () => {
    await env.close();
    fs.rmSync(work, { recursive: true, force: true });
  });
  const auth = await devLogin(env.api, '截图反馈');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8' +
    'z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  const created = await env.api.ok('POST', '/feedback', {
    token: auth.token,
    body: {
      type: 'issue',
      category: 'map',
      content: '地图白屏，附带一张截图。',
      images: [{ data: png, mimeType: 'image/png' }]
    }
  });
  assert.equal(created.feedback.imageCount, 1);
  const id = created.feedback.id;

  // 文件落在数据目录的 feedback/ 下。
  const dir = path.join(work, 'feedback');
  assert.ok(fs.existsSync(dir), '缺少 feedback 目录');
  assert.equal(fs.readdirSync(dir).length, 1);

  // 管理员能看到图片清单；用户端只给数量，不给文件名。
  const detail = await env.api.ok('GET', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(detail.feedback.images.length, 1);
  assert.match(detail.feedback.images[0].name, /^[0-9a-f-]{36}-0\.png$/);
  const mine = await env.api.ok('GET', `/me/feedback/${id}`, { token: auth.token });
  assert.equal(mine.feedback.imageCount, 1);
  assert.equal(mine.feedback.images, undefined);
  const list = await env.api.ok('GET', '/admin/feedback', {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(list.items[0].images.length, 1);

  // 截图必须带管理员令牌才能取。
  const anon = await fetch(`${env.api.base}/admin/feedback/${id}/image/0`);
  assert.equal(anon.status, 401);
  const image = await fetch(`${env.api.base}/admin/feedback/${id}/image/0`, {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(image.status, 200);
  assert.match(image.headers.get('content-type') ?? '', /image\/png/);
  const bytes = new Uint8Array(await image.arrayBuffer());
  assert.ok(bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50, '返回的不是 PNG 字节');

  // 校验：张数、类型、内容与声明是否一致。
  const tooMany = await env.api.raw('POST', '/feedback', {
    token: auth.token,
    body: {
      type: 'issue', category: 'map', content: '四张截图应该被拒绝。',
      images: [1, 2, 3, 4].map(() => ({ data: png, mimeType: 'image/png' }))
    }
  });
  assert.equal(tooMany.status, 400);
  const badType = await env.api.raw('POST', '/feedback', {
    token: auth.token,
    body: {
      type: 'issue', category: 'map', content: 'gif 应该被拒绝。',
      images: [{ data: png, mimeType: 'image/gif' }]
    }
  });
  assert.equal(badType.status, 400);
  const badMagic = await env.api.raw('POST', '/feedback', {
    token: auth.token,
    body: {
      type: 'issue', category: 'map', content: '内容不是 PNG 时应拒绝。',
      images: [{ data: Buffer.from('hello world').toString('base64'), mimeType: 'image/png' }]
    }
  });
  assert.equal(badMagic.status, 400);

  // 删除反馈时截图文件一起清掉。
  await env.api.ok('DELETE', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': adminToken }
  });
  const gone = await fetch(`${env.api.base}/admin/feedback/${id}/image/0`, {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(gone.status, 404);
  assert.equal(fs.existsSync(dir) ? fs.readdirSync(dir).length : 0, 0, '截图文件应被删除');
});
