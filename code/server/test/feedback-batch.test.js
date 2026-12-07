import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, devLogin } from './helpers.js';

test('后台批量：多选改状态与写答复，一次保存，找不到的 id 回在 missing 里', async (t) => {
  const adminToken = 'batch-admin-token';
  const env = await startTestServer({ adminToken });
  t.after(() => env.close());
  const admin = { headers: { 'x-admin-token': adminToken } };
  const auth = await devLogin(env.api, '批量用户');
  const first = await env.api.ok('POST', '/feedback', {
    token: auth.token,
    body: { type: 'issue', category: 'map', content: '第一条：地图上的字看不清。' }
  });
  const second = await env.api.ok('POST', '/feedback', {
    token: auth.token,
    body: { type: 'suggestion', category: 'record', content: '第二条：记录列表想按月份折叠。' }
  });

  const unauthorized = await fetch(env.api.base + '/admin/feedback/batch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids: [first.feedback.id], status: 'closed' })
  });
  assert.equal(unauthorized.status, 401, '没有令牌不能批量改');
  const stillNew = await env.api.ok('GET', '/admin/feedback/' + first.feedback.id, admin);
  assert.equal(stillNew.feedback.status, 'new', '没令牌的请求不能改到数据');

  const result = await env.api.ok('POST', '/admin/feedback/batch', {
    headers: { 'x-admin-token': adminToken },
    body: {
      ids: [first.feedback.id, second.feedback.id, 'deleted-id', second.feedback.id],
      status: 'in_progress',
      reply: '已经收到，这个版本会一起看看。'
    }
  });
  assert.equal(result.updated, 2, '两条都更新了（重复 id 只算一次）');
  assert.deepEqual(result.missing, ['deleted-id'], '不存在的 id 单独回报，不算失败');

  const one = await env.api.ok('GET', '/admin/feedback/' + first.feedback.id, admin);
  assert.equal(one.feedback.status, 'in_progress');
  assert.equal(one.feedback.reply, '已经收到，这个版本会一起看看。');
  const statusEvents = one.feedback.history.filter((event) => event.status === 'in_progress');
  assert.equal(statusEvents.length, 1, '状态变更写进处理进展');
  const replyEvents = one.feedback.history.filter((event) => event.reply !== undefined);
  assert.equal(replyEvents.length, 1, '答复也写进处理进展');

  // 用户侧能看到状态与答复：这是批量处理的意义，别只改后台的表。
  const mine = await env.api.ok('GET', '/me/feedback', { token: auth.token });
  const seen = mine.items.find((item) => item.id === first.feedback.id);
  assert.equal(seen.status, 'in_progress');
  assert.equal(seen.reply, '已经收到，这个版本会一起看看。');
});

test('后台批量：参数校验与只改状态不改答复', async (t) => {
  const adminToken = 'batch-validate-token';
  const env = await startTestServer({ adminToken });
  t.after(() => env.close());
  const admin = { headers: { 'x-admin-token': adminToken } };
  const auth = await devLogin(env.api, '批量用户二号');
  const created = await env.api.ok('POST', '/feedback', {
    token: auth.token,
    body: { type: 'issue', category: 'other', content: '只改状态的那条。' }
  });

  const cases = [
    [{ ids: [], status: 'closed' }, '空 ids'],
    [{ ids: 'abc', status: 'closed' }, 'ids 不是数组'],
    [{ ids: [created.feedback.id, 42], status: 'closed' }, 'id 里有非字符串'],
    [{ ids: [created.feedback.id], status: 'done' }, '状态不在枚举里'],
    [{ ids: [created.feedback.id] }, '没给任何字段'],
    [{ ids: [created.feedback.id], reply: 'x'.repeat(2001) }, '答复超长'],
    [{ ids: Array.from({ length: 201 }, (_, index) => 'id-' + index), status: 'closed' }, '超过 200 条']
  ];
  for (const [body, label] of cases) {
    const response = await env.api.raw('POST', '/admin/feedback/batch', { headers: { 'x-admin-token': adminToken }, body });
    assert.equal(response.status, 400, label + ' 应该被拒');
  }

  const result = await env.api.ok('POST', '/admin/feedback/batch', {
    headers: { 'x-admin-token': adminToken },
    body: { ids: [created.feedback.id], status: 'resolved' }
  });
  assert.equal(result.updated, 1);
  const after = await env.api.ok('GET', '/admin/feedback/' + created.feedback.id, admin);
  assert.equal(after.feedback.status, 'resolved');
  assert.equal(after.feedback.reply, '', '没传答复就不要动原来的答复');
});
