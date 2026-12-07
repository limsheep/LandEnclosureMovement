import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, devLogin } from './helpers.js';
import { readZipEntry } from '../src/xlsx.js';

test('后台按系统筛选：鸿蒙与安卓各看各的，导出跟着同一套条件走', async (t) => {
  const adminToken = 'platform-admin-token';
  const env = await startTestServer({ adminToken });
  t.after(() => env.close());
  const admin = { headers: { 'x-admin-token': adminToken } };

  const harmonyUser = await devLogin(env.api, '鸿蒙用户');
  const androidUser = await devLogin(env.api, '安卓用户');
  const harmony = await env.api.ok('POST', '/feedback', {
    token: harmonyUser.token,
    body: {
      type: 'issue',
      category: 'map',
      content: '鸿蒙这条：地图上的领地边界糊。',
      platform: 'HarmonyOS',
      deviceModel: 'ALN-AL80',
      osVersion: 'HarmonyOS 6.0 / API 20'
    }
  });
  const android = await env.api.ok('POST', '/feedback', {
    token: androidUser.token,
    body: {
      type: 'suggestion',
      category: 'record',
      content: '安卓这条：记录列表想按周折叠。',
      platform: 'android',
      deviceModel: 'Pixel 9',
      osVersion: 'Android 16'
    }
  });

  const all = await env.api.ok('GET', '/admin/feedback?limit=100', admin);
  assert.equal(all.total, 2, '不筛选时两条都在');

  const onlyHarmony = await env.api.ok('GET', '/admin/feedback?limit=100&platform=harmony', admin);
  assert.equal(onlyHarmony.total, 1);
  assert.equal(onlyHarmony.items[0].id, harmony.feedback.id);
  assert.equal(onlyHarmony.items[0].platform, 'HarmonyOS');

  const onlyAndroid = await env.api.ok('GET', '/admin/feedback?limit=100&platform=android', admin);
  assert.equal(onlyAndroid.total, 1);
  assert.equal(onlyAndroid.items[0].id, android.feedback.id);

  const bad = await env.api.raw('GET', '/admin/feedback?platform=ios', admin);
  assert.equal(bad.status, 400, '只认鸿蒙与安卓，别的值要报错');

  // 导出与列表同一套筛选：只导出鸿蒙那一条，另一条不能混进去。
  const response = await fetch(env.api.base + '/admin/feedback/export.xlsx?platform=harmony', {
    headers: { 'x-admin-token': adminToken }
  });
  assert.equal(response.status, 200);
  const buffer = Buffer.from(await response.arrayBuffer());
  const sheet1 = readZipEntry(buffer, 'xl/worksheets/sheet1.xml').toString('utf8');
  assert.ok(sheet1.includes('鸿蒙这条'), '命中筛选的反馈要导出来');
  assert.ok(!sheet1.includes('安卓这条'), '被筛掉的反馈不能出现在导出里');
  const summary = readZipEntry(buffer, 'xl/worksheets/sheet2.xml').toString('utf8');
  assert.ok(summary.includes('平台'), '统计页要写明按平台筛过');
  assert.ok(summary.includes('鸿蒙'), '统计页要写出是鸿蒙');
});

test('后台按系统筛选：老反馈没有 platform 时不落到任何一侧', async (t) => {
  const adminToken = 'platform-legacy-token';
  const env = await startTestServer({ adminToken });
  t.after(() => env.close());
  const admin = { headers: { 'x-admin-token': adminToken } };
  const user = await devLogin(env.api, '老用户');
  const legacy = await env.api.ok('POST', '/feedback', {
    token: user.token,
    body: { type: 'issue', category: 'other', content: '没带平台的老反馈。' }
  });

  const harmony = await env.api.ok('GET', '/admin/feedback?platform=harmony', admin);
  const android = await env.api.ok('GET', '/admin/feedback?platform=android', admin);
  assert.equal(harmony.total, 0, '没 platform 的不能算鸿蒙');
  assert.equal(android.total, 0, '没 platform 的不能算安卓');
  const all = await env.api.ok('GET', '/admin/feedback', admin);
  assert.ok(all.items.some((item) => item.id === legacy.feedback.id), '但「全部系统」里还在');
});
