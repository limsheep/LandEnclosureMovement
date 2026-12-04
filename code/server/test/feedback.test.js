import test from 'node:test';
import assert from 'node:assert/strict';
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
