/**
 * 体验流程 · 通知（EXP-NOTI-01 ~ EXP-NOTI-06）
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  assertAreaClose,
  loopPoints,
  runSession,
  startSession,
  uploadPoints
} from '../lib/track.mjs';

async function withServer(t) {
  const env = await startServer();
  t.after(async () => {
    await env.close();
  });
  return env;
}

function slowLoop(options = { width: 300, height: 200, spacing: 10 }) {
  return loopPoints(options, { speed: 3, dtMs: 3330 });
}

test('EXP-NOTI-01 部分失去：面积、对方昵称、块范围与未读数', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '被圈走的阿甲');
  const bob = await login(api, '圈地的阿乙');

  await runSession(api, alice.token, 'run', slowLoop());
  await runSession(api, bob.token, 'run', slowLoop({
    x0: 200, y0: 0, width: 200, height: 200, spacing: 10
  }));

  const list = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(list.unread, 1);
  assert.equal(list.notifications.length, 1);
  const notice = list.notifications[0];
  assert.equal(notice.sport, 'run');
  assert.equal(notice.event, 'partial_lost');
  assertAreaClose(notice.areaM2, 20000, 0.03);
  assert.equal(notice.counterPartyNickname, '圈地的阿乙');
  assert.equal(notice.read, false);
  assert.equal(notice.bbox.length, 4);
  assert.ok(notice.bbox[0] < notice.bbox[2]);
  assert.ok(notice.bbox[1] < notice.bbox[3]);
  assert.ok(Date.parse(notice.occurredAt) > 0);
  assert.ok(notice.territoryId);
});

test('EXP-NOTI-02 整块失去：event 与面积用于“一整块”文案', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '整块被拿走');
  const bob = await login(api, '整块拿走');
  await runSession(api, alice.token, 'run', slowLoop({ width: 200, height: 200, spacing: 10 }));
  await runSession(api, bob.token, 'run', slowLoop({
    x0: -5, y0: -5, width: 210, height: 210, spacing: 10
  }));

  const list = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(list.notifications.length, 1);
  assert.equal(list.notifications[0].event, 'whole_lost');
  assertAreaClose(list.notifications[0].areaM2, 40000, 0.03);
});

test('EXP-NOTI-03 标为已读：未读数减少，刷新后仍为已读', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '收通知的人');
  const bob = await login(api, '发通知的人');
  await runSession(api, alice.token, 'run', slowLoop());
  await runSession(api, bob.token, 'run', slowLoop({
    x0: 200, y0: 0, width: 200, height: 200, spacing: 10
  }));

  const before = await api.ok('GET', '/notifications', { token: alice.token });
  const id = before.notifications[0].id;
  const read = await api.raw('POST', `/notifications/${id}/read`, { token: alice.token });
  assert.equal(read.status, 204);

  const after = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(after.unread, 0);
  assert.equal(after.notifications[0].read, true);

  const again = await api.raw('POST', `/notifications/${id}/read`, { token: alice.token });
  assert.equal(again.status, 204, '重复标已读应幂等');

  const outsider = await api.raw('POST', `/notifications/${id}/read`, { token: bob.token });
  assert.equal(outsider.status, 403);
  assert.equal(outsider.body.error.code, 'FORBIDDEN');
});

test('EXP-NOTI-04 通知按时间倒序，limit 只影响列表不影响未读数', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '多次被圈');
  const bob = await login(api, '连续圈地');
  await runSession(api, alice.token, 'run', slowLoop());
  await runSession(api, bob.token, 'run', slowLoop({
    x0: 0, y0: 0, width: 200, height: 200, spacing: 10
  }));
  await new Promise((resolve) => setTimeout(resolve, 15));
  await runSession(api, bob.token, 'run', slowLoop({
    x0: 100, y0: 0, width: 200, height: 200, spacing: 10
  }));

  const all = await api.ok('GET', '/notifications?limit=100', { token: alice.token });
  assert.ok(all.notifications.length >= 2);
  assert.ok(Date.parse(all.notifications[0].occurredAt) >= Date.parse(all.notifications[1].occurredAt));

  const limited = await api.ok('GET', '/notifications?limit=1', { token: alice.token });
  assert.equal(limited.notifications.length, 1);
  assert.equal(limited.notifications[0].id, all.notifications[0].id);
  assert.equal(limited.unread, all.unread);

  const invalid = await api.raw('GET', '/notifications?limit=0', { token: alice.token });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'INVALID_ARGUMENT');
});

test('EXP-NOTI-05 对方注销后，历史通知显示“已注销用户”', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '留下来的人');
  const bob = await login(api, '要注销的人');
  await runSession(api, alice.token, 'run', slowLoop());
  await runSession(api, bob.token, 'run', slowLoop({
    x0: 200, y0: 0, width: 200, height: 200, spacing: 10
  }));
  await api.ok('DELETE', '/me', { token: bob.token });

  const list = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(list.notifications.length, 1);
  assert.equal(list.notifications[0].counterPartyNickname, '已注销用户');
});

test('EXP-NOTI-06 进行中的轨迹不产生通知', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '被观察的人');
  const bob = await login(api, '正在靠近的人');
  await runSession(api, alice.token, 'run', slowLoop());

  // 阿乙开始并上传轨迹，但还没结束：不应通知阿甲“有人正在靠近”。
  const session = await startSession(api, bob.token, 'run');
  await uploadPoints(api, bob.token, session.id, slowLoop({
    x0: 0, y0: 0, width: 200, height: 200, spacing: 10
  }));

  const list = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(list.unread, 0);
  assert.equal(list.notifications.length, 0);
});
