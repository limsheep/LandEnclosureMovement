/**
 * 体验流程 · 问题与建议 / 反馈后台（EXP-FEEDBACK-01 ~ EXP-FEEDBACK-09）
 *
 * 覆盖 1.1+ 的反馈功能：提交（含版本、设备、日志）、我的反馈、处理进展、
 * 官方答复、管理员后台、限流与校验。2.0 版本继续沿用该入口。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';

const ADMIN = 'test-admin-token';

async function withServer(t, options = {}) {
  const env = await startServer(options);
  t.after(async () => {
    await env.close();
  });
  return env;
}

function admin(api, path, options = {}) {
  return api.ok('GET', path, {
    ...options,
    headers: { 'x-admin-token': ADMIN, ...(options.headers ?? {}) }
  });
}

function issueBody(overrides = {}) {
  return {
    type: 'issue',
    category: 'location',
    content: '定位一直停在景明公寓，走到美景西路也没有更新。',
    contact: 'tester@example.com',
    appVersion: '1.3.0',
    versionCode: 1003000,
    platform: 'HarmonyOS',
    deviceModel: 'Test Phone',
    osVersion: 'HarmonyOS 7 / API 26',
    logText: '[INFO] location start\n[WARN] fix stale 12s\n',
    ...overrides
  };
}

test('EXP-FEEDBACK-01 提交问题：保存版本、设备、日志，并出现在「我的反馈」', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '反馈提交');

  const created = await api.ok('POST', '/feedback', {
    token: user.token,
    body: issueBody()
  });
  assert.match(created.feedback.id, /^[0-9a-f-]{36}$/);
  assert.equal(created.feedback.status, 'new');
  assert.ok(Date.parse(created.feedback.createdAt) > 0);

  const mine = await api.ok('GET', '/me/feedback', { token: user.token });
  assert.equal(mine.items.length, 1);
  const item = mine.items[0];
  assert.equal(item.id, created.feedback.id);
  assert.equal(item.type, 'issue');
  assert.equal(item.category, 'location');
  assert.match(item.content, /景明公寓/);
  assert.equal(item.status, 'new');
  assert.equal(item.reply, '');
  assert.equal(item.hasLogs, true);
  assert.ok(item.createdAt.length > 0);

  const detail = await api.ok('GET', `/me/feedback/${created.feedback.id}`, {
    token: user.token
  });
  assert.equal(detail.feedback.appVersion, '1.3.0');
  assert.equal(detail.feedback.versionCode, 1003000);
  assert.ok(detail.feedback.history.length >= 1);
  assert.equal(detail.feedback.history[0].status, 'new');
  assert.equal(detail.feedback.logText, undefined, '用户详情不下发原始日志');
  assert.equal(detail.feedback.adminNote, undefined, '内部备注不对用户展示');
});

test('EXP-FEEDBACK-02 提交建议：类型/分类可查，不附带日志时 hasLogs=false', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '反馈建议');
  const created = await api.ok('POST', '/feedback', {
    token: user.token,
    body: {
      type: 'suggestion',
      category: 'map',
      content: '希望地图上的比例尺可以点击切换公制/英制。'
    }
  });
  const detail = await api.ok('GET', `/me/feedback/${created.feedback.id}`, {
    token: user.token
  });
  assert.equal(detail.feedback.type, 'suggestion');
  assert.equal(detail.feedback.category, 'map');
  assert.equal(detail.feedback.hasLogs, false);
  assert.equal(detail.feedback.appVersion, '');
});

test('EXP-FEEDBACK-03 反馈校验：类型、分类、内容长度、联系方式与日志上限', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '反馈校验');
  const cases = [
    ['非法类型', issueBody({ type: 'complaint' })],
    ['非法分类', issueBody({ category: 'unknown' })],
    ['内容太短', issueBody({ content: '太短' })],
    ['内容太长', issueBody({ content: 'x'.repeat(2001) })],
    ['联系方式太长', issueBody({ contact: 'c'.repeat(201) })],
    ['日志超过 64KB', issueBody({ logText: 'x'.repeat(65537) })]
  ];
  for (const [label, body] of cases) {
    const result = await api.raw('POST', '/feedback', { token: user.token, body });
    assert.equal(result.status, 400, label);
    assert.equal(result.body.error.code, 'INVALID_ARGUMENT', label);
    assert.ok(result.body.error.message.length > 0, label);
  }

  const noAuth = await api.raw('POST', '/feedback', { body: issueBody() });
  assert.equal(noAuth.status, 401);
  assert.equal(noAuth.body.error.code, 'UNAUTHORIZED');

  const trimmed = await api.ok('POST', '/feedback', {
    token: user.token,
    body: issueBody({ content: '   前后有空格但内容合法   ' })
  });
  const detail = await api.ok('GET', `/me/feedback/${trimmed.feedback.id}`, {
    token: user.token
  });
  assert.equal(detail.feedback.content, '前后有空格但内容合法');
});

test('EXP-FEEDBACK-04 反馈限流：每小时第 31 条返回 FEEDBACK_RATE_LIMIT', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '反馈限流');
  const limit = 30;
  for (let index = 0; index < limit; index++) {
    await api.ok('POST', '/feedback', {
      token: user.token,
      body: issueBody({ content: `第 ${index + 1} 条反馈，内容足够长。` })
    });
  }
  const blocked = await api.raw('POST', '/feedback', {
    token: user.token,
    body: issueBody({ content: `第 ${limit + 1} 条反馈，应该被限流。` })
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'FEEDBACK_RATE_LIMIT');
  assert.match(blocked.body.error.message, /这一小时已经发了 30 条反馈/);
});

test('EXP-FEEDBACK-05 我的反馈：按时间倒序，用户之间完全隔离', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '反馈阿甲');
  const bob = await login(api, '反馈阿乙');

  await api.ok('POST', '/feedback', {
    token: alice.token,
    body: issueBody({ content: '阿甲的第一条反馈，内容足够长。' })
  });
  await new Promise((resolve) => setTimeout(resolve, 15));
  const second = await api.ok('POST', '/feedback', {
    token: alice.token,
    body: issueBody({ content: '阿甲的第二条反馈，内容足够长。' })
  });
  await api.ok('POST', '/feedback', {
    token: bob.token,
    body: issueBody({ content: '阿乙自己的反馈，内容足够长。' })
  });

  const aliceList = await api.ok('GET', '/me/feedback', { token: alice.token });
  assert.equal(aliceList.items.length, 2);
  assert.equal(aliceList.items[0].id, second.feedback.id);
  assert.ok(Date.parse(aliceList.items[0].createdAt) >= Date.parse(aliceList.items[1].createdAt));

  const bobList = await api.ok('GET', '/me/feedback', { token: bob.token });
  assert.equal(bobList.items.length, 1);
  assert.equal(bobList.items[0].content, '阿乙自己的反馈，内容足够长。');

  const forbidden = await api.raw('GET', `/me/feedback/${second.feedback.id}`, {
    token: bob.token
  });
  assert.equal(forbidden.status, 404);
  assert.equal(forbidden.body.error.code, 'NOT_FOUND');
});

test('EXP-FEEDBACK-06 反馈后台：令牌鉴权、统计、筛选与列表不返回大段日志', async (t) => {
  const { api } = await withServer(t, { adminToken: ADMIN });
  const user = await login(api, '后台数据');
  const issue = await api.ok('POST', '/feedback', {
    token: user.token,
    body: issueBody()
  });
  await api.ok('POST', '/feedback', {
    token: user.token,
    body: issueBody({ type: 'suggestion', category: 'map', content: '建议把图例做得再小一点。' })
  });

  assert.equal((await api.raw('GET', '/admin/stats')).status, 401);
  assert.equal((await api.raw('GET', '/admin/stats', {
    headers: { 'x-admin-token': 'wrong' }
  })).status, 401);

  const stats = await admin(api, '/admin/stats');
  assert.equal(stats.total, 2);
  assert.equal(stats.byStatus.new, 2);
  assert.equal(stats.byType.issue, 1);
  assert.equal(stats.byType.suggestion, 1);

  const list = await admin(api, '/admin/feedback?status=new&type=issue&q=' + encodeURIComponent('景明'));
  assert.equal(list.total, 1);
  assert.equal(list.items[0].id, issue.feedback.id);
  assert.equal(list.items[0].logText, undefined, '列表不返回大段日志');

  const detail = await admin(api, `/admin/feedback/${issue.feedback.id}`);
  assert.equal(detail.feedback.contact, 'tester@example.com');
  assert.match(detail.feedback.logText, /stale/);
  assert.match(detail.feedback.deviceModel, /Test Phone/);

  const limited = await admin(api, '/admin/feedback?limit=1&offset=0');
  assert.equal(limited.items.length, 1);
  assert.equal(limited.total, 2);
});

test('EXP-FEEDBACK-07 后台处理：状态与答复写入时间线，用户可见、内部备注不可见', async (t) => {
  const { api } = await withServer(t, { adminToken: ADMIN });
  const user = await login(api, '后台处理');
  const created = await api.ok('POST', '/feedback', {
    token: user.token,
    body: issueBody()
  });
  const id = created.feedback.id;

  const inProgress = await api.ok('PATCH', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': ADMIN },
    body: { status: 'in_progress' }
  });
  assert.equal(inProgress.feedback.status, 'in_progress');

  const replied = await api.ok('PATCH', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': ADMIN },
    body: { status: 'resolved', reply: '已修复定位刷新，1.4.0 会带上。', adminNote: '已复现' }
  });
  assert.equal(replied.feedback.reply, '已修复定位刷新，1.4.0 会带上。');
  assert.equal(replied.feedback.adminNote, '已复现');

  const mine = await api.ok('GET', `/me/feedback/${id}`, { token: user.token });
  assert.equal(mine.feedback.status, 'resolved');
  assert.match(mine.feedback.reply, /1\.4\.0/);
  assert.equal(mine.feedback.adminNote, undefined);
  assert.ok(mine.feedback.history.length >= 3, '至少有 new / in_progress / resolved 三条进展');
  assert.ok(mine.feedback.history.some((event) => event.status === 'in_progress'));
  assert.ok(mine.feedback.history.some((event) => typeof event.reply === 'string' && event.reply.length > 0));

  const list = await api.ok('GET', '/me/feedback', { token: user.token });
  assert.equal(list.items[0].status, 'resolved');
  assert.match(list.items[0].reply, /1\.4\.0/);

  for (const [label, body, status] of [
    ['非法状态', { status: 'done' }, 400],
    ['答复太长', { reply: 'x'.repeat(2001) }, 400],
    ['没有可更新字段', {}, 400]
  ]) {
    const result = await api.raw('PATCH', `/admin/feedback/${id}`, {
      headers: { 'x-admin-token': ADMIN },
      body
    });
    assert.equal(result.status, status, label);
  }
  const missing = await api.raw('PATCH', '/admin/feedback/not-found', {
    headers: { 'x-admin-token': ADMIN },
    body: { status: 'closed' }
  });
  assert.equal(missing.status, 404);
});

test('EXP-FEEDBACK-08 反馈后台页面可打开，未配置 ADMIN_TOKEN 时接口关闭', async (t) => {
  const configured = await withServer(t, { adminToken: ADMIN });
  const page = await configured.api.raw('GET', '/admin/ui');
  assert.equal(page.status, 200);
  assert.match(page.text, /问题与建议后台/);
  assert.match(page.text, /管理员登录/);

  const closed = await startServer();
  t.after(async () => {
    await closed.close();
  });
  const off = await closed.api.raw('GET', '/admin/stats');
  assert.equal(off.status, 404);
  assert.equal(off.body.error.code, 'NOT_FOUND');
});

test('EXP-FEEDBACK-09 管理员删除反馈后用户列表与详情同步消失', async (t) => {
  const { api } = await withServer(t, { adminToken: ADMIN });
  const user = await login(api, '删除反馈');
  const created = await api.ok('POST', '/feedback', {
    token: user.token,
    body: issueBody()
  });
  const id = created.feedback.id;

  const removed = await api.raw('DELETE', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': ADMIN }
  });
  assert.equal(removed.status, 204);
  assert.equal((await api.raw('GET', `/me/feedback/${id}`, { token: user.token })).status, 404);
  assert.equal((await api.ok('GET', '/me/feedback', { token: user.token })).items.length, 0);
  assert.equal((await api.raw('GET', `/admin/feedback/${id}`, {
    headers: { 'x-admin-token': ADMIN }
  })).status, 404);
});
