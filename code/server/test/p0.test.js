import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, devLogin, runSession, loopPoints,
  listTerritories, bboxString } from './helpers.js';
import { TRACK_POLICY } from '../src/config.js';

async function createFinished(api, token) {
  const created = await api.ok('POST', '/sessions', {
    token,
    body: { sport: 'run' }
  });
  await api.ok('POST', `/sessions/${created.session.id}/finish`, {
    token,
    body: { endedAt: new Date().toISOString() }
  });
  return created.session;
}

test('P0 常量：D8 尘埃 1 m²、闭合候选最多 64', () => {
  assert.equal(TRACK_POLICY.FRAGMENT_MIN_M2, 1);
  assert.equal(TRACK_POLICY.MAX_CLOSURE_CANDIDATES, 64);
});

test('云端记录分页：limit / before / hasMore / nextBefore', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const auth = await devLogin(env.api, '分页测试');

  for (let i = 0; i < 3; i += 1) {
    await createFinished(env.api, auth.token);
    await new Promise((resolve) => setTimeout(resolve, 8));
  }

  const first = await env.api.ok('GET', '/sessions?limit=2', { token: auth.token });
  assert.equal(first.sessions.length, 2);
  assert.equal(first.hasMore, true);
  assert.equal(typeof first.nextBefore, 'string');

  const second = await env.api.ok(
    'GET', `/sessions?limit=2&before=${encodeURIComponent(first.nextBefore)}`,
    { token: auth.token });
  assert.equal(second.sessions.length, 1);
  assert.equal(second.hasMore, false);
});

test('D9 稳定领地 id：整块划转只换主人，id/lineage 不变', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const alice = await devLogin(api, 'D9 原主');
  const bob = await devLogin(api, 'D9 夺取者');
  const carol = await devLogin(api, 'D9 再夺取');

  await runSession(api, alice.token, 'run', loopPoints({ width: 200, height: 200 }));
  const before = await listTerritories(api, alice.token, 'run', bboxString());
  const original = before.territories[0];
  assert.ok(original.id);
  assert.equal(original.lineageId, original.id);
  assert.equal(original.revision, 1);

  await runSession(api, bob.token, 'run',
    loopPoints({ x0: -10, y0: -10, width: 220, height: 220 }));
  const afterBob = await listTerritories(api, bob.token, 'run', bboxString());
  assert.equal(afterBob.territories.length, 1);
  assert.equal(afterBob.territories[0].id, original.id, '整块划转后 id 不变');
  assert.equal(afterBob.territories[0].lineageId, original.lineageId);
  assert.equal(afterBob.territories[0].owner.id, bob.user.id);
  assert.equal(afterBob.territories[0].revision, 2);

  await runSession(api, carol.token, 'run',
    loopPoints({ x0: -10, y0: -10, width: 220, height: 220 }));
  const afterCarol = await listTerritories(api, carol.token, 'run', bboxString());
  assert.equal(afterCarol.territories[0].id, original.id, '再次整块划转 id 仍不变');
  assert.equal(afterCarol.territories[0].revision, 3);
});

test('D10 领地命名：2–8 字符、owner 权限、7 天冷却、编年史', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const owner = await devLogin(api, '命名原主');
  const other = await devLogin(api, '命名路人');

  await runSession(api, owner.token, 'run', loopPoints({ width: 200, height: 200 }));
  const listed = await listTerritories(api, owner.token, 'run', bboxString());
  const id = listed.territories[0].id;

  const tooShort = await api.raw('POST', `/territories/${id}/name`, {
    token: owner.token, body: { name: '一' }
  });
  assert.equal(tooShort.status, 400);

  const forbidden = await api.raw('POST', `/territories/${id}/name`, {
    token: other.token, body: { name: '别人的地' }
  });
  assert.equal(forbidden.status, 403);

  const named = await api.ok('POST', `/territories/${id}/name`, {
    token: owner.token, body: { name: '晨跑基地' }
  });
  assert.equal(named.territory.name, '晨跑基地');
  assert.equal(named.territory.revision, 2);
  assert.ok(named.territory.lineageEvents.some((item) => item.type === 'renamed'));

  const again = await api.raw('POST', `/territories/${id}/name`, {
    token: owner.token, body: { name: '再改一次' }
  });
  assert.equal(again.status, 429);
  assert.equal(again.body.error.code, 'RENAME_COOLDOWN');
});

test('护照：16 枚印章，首块领地解锁首印/有地的人/第一步', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const auth = await devLogin(api, '护照测试');
  const empty = await api.ok('GET', '/me/passport', { token: auth.token });
  assert.equal(empty.total, 16);
  assert.equal(empty.earnedCount, 0);
  assert.equal(empty.title, '见习制图师');

  await runSession(api, auth.token, 'run', loopPoints({ width: 200, height: 200 }));
  const earned = await api.ok('GET', '/me/passport', { token: auth.token });
  assert.ok(earned.earnedCount >= 3);
  const byId = new Map(earned.stamps.map((stamp) => [stamp.id, stamp]));
  assert.equal(byId.get('first_step').earned, true);
  assert.equal(byId.get('first_grant').earned, true);
  assert.equal(byId.get('first_territory').earned, true);
});

test('夺回：7 天内重新覆盖失地，写 reclaim、+20 分并关闭失地卡', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const alice = await devLogin(api, '夺回原主');
  const bob = await devLogin(api, '夺回对手');
  await runSession(api, alice.token, 'run', loopPoints({ width: 200, height: 200 }));
  await runSession(api, bob.token, 'run', loopPoints({ width: 160, height: 160 }));

  const before = await api.ok('GET', '/me/season?sport=run', { token: alice.token });
  await runSession(api, alice.token, 'run', loopPoints({ width: 200, height: 200 }));
  const after = await api.ok('GET', '/me/season?sport=run', { token: alice.token });
  assert.ok(after.points >= before.points + 20);

  const notes = await api.ok('GET', '/notifications', { token: alice.token });
  assert.ok(notes.notifications.some((item) => item.event === 'reclaim'));
  const lost = await api.ok('GET', '/me/lost', { token: alice.token });
  assert.equal(lost.items.length, 0);
});

test('赛季奖励：分不足返回 REWARD_LOCKED，非法阈值 400', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const auth = await devLogin(api, '奖励测试');
  const locked = await api.raw('POST', '/me/season/reward', {
    token: auth.token, body: { sport: 'run', threshold: 200 }
  });
  assert.equal(locked.status, 403);
  assert.equal(locked.body.error.code, 'REWARD_LOCKED');
  const invalid = await api.raw('POST', '/me/season/reward', {
    token: auth.token, body: { sport: 'run', threshold: 123 }
  });
  assert.equal(invalid.status, 400);
});

test('变化记录：结算写入 gained，7 天内可查', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const auth = await devLogin(api, '变化测试');
  await runSession(api, auth.token, 'run', loopPoints({ width: 200, height: 200 }));
  const changes = await api.ok('GET', '/changes?sport=run&days=7', { token: auth.token });
  assert.ok(changes.items.length >= 1);
  const gained = changes.items.find((item) => item.type === 'gained');
  assert.ok(gained);
  assert.equal(gained.user.id, auth.user.id);
  assert.ok(Array.isArray(gained.bbox));
});

test('对手雷达：5 km 内面积前 3，排除自己', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const me = await devLogin(api, '雷达本人');
  const rival = await devLogin(api, '雷达对手');
  await runSession(api, me.token, 'run', loopPoints({ width: 200, height: 200 }));
  await runSession(api, rival.token, 'run', loopPoints({ x0: 300, y0: 0, width: 200, height: 200 }));

  const bbox = bboxString({ minX: -500, minY: -500, maxX: 1000, maxY: 1000 });
  const result = await api.ok('GET', `/opponents?sport=run&bbox=${encodeURIComponent(bbox)}`, {
    token: me.token
  });
  assert.equal(result.radiusM, 5000);
  assert.ok(result.opponents.length >= 1);
  assert.equal(result.opponents[0].user.id, rival.user.id);
  assert.ok(result.opponents.every((item) => item.user.id !== me.user.id));
});

test('每日悬赏：完成运动/圈地自动领取 20 分，第二次不重复领取', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const auth = await devLogin(api, '悬赏测试');
  await runSession(api, auth.token, 'run', loopPoints({ width: 200, height: 200 }));

  const first = await api.ok('GET', '/me/bounties?sport=run', { token: auth.token });
  assert.equal(first.bounties.length, 3);
  assert.ok(first.awarded >= 40);
  assert.equal(first.bounties[0].completed, true);
  assert.equal(first.bounties[2].completed, true);

  const second = await api.ok('GET', '/me/bounties?sport=run', { token: auth.token });
  assert.equal(second.awarded, 0);
});

test('赛季：结算发放后获得当周分数，并进入榜单', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const auth = await devLogin(api, '赛季测试');
  const before = await api.ok('GET', '/me/season?sport=run', { token: auth.token });
  assert.equal(before.points, 0);

  await runSession(api, auth.token, 'run', loopPoints({ width: 200, height: 200 }));
  const after = await api.ok('GET', '/me/season?sport=run', { token: auth.token });
  assert.ok(after.points >= 10);
  assert.equal(after.weekId.length, 10);

  const board = await api.ok('GET', '/season/leaderboard?sport=run&scope=national', {
    token: auth.token
  });
  assert.equal(board.entries.length, 1);
  assert.equal(board.entries[0].user.id, auth.user.id);
  assert.equal(board.self.points, after.points);
});

test('徽记：按固定印章解锁，mountain 可用，seal 需 12 枚', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const auth = await devLogin(api, '徽记测试');
  await runSession(api, auth.token, 'run', loopPoints({ width: 200, height: 200 }));
  const listed = await listTerritories(api, auth.token, 'run', bboxString());
  const id = listed.territories[0].id;

  const passport = await api.ok('GET', '/me/passport', { token: auth.token });
  assert.equal(passport.emblems.length, 12);
  assert.equal(passport.emblems[0].unlocked, true);

  const set = await api.ok('POST', `/territories/${id}/emblem`, {
    token: auth.token, body: { emblem: 'mountain' }
  });
  assert.equal(set.territory.emblem, 'mountain');
  assert.ok(set.territory.lineageEvents.some((event) => event.type === 'emblem_changed'));

  const locked = await api.raw('POST', `/territories/${id}/emblem`, {
    token: auth.token, body: { emblem: 'seal' }
  });
  assert.equal(locked.status, 403);
  assert.equal(locked.body.error.code, 'EMBLEM_LOCKED');
});

test('通知全部已读：只清自己的未读，返回 read/unread=0', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const { api } = env;
  const alice = await devLogin(api, '通知原主');
  const bob = await devLogin(api, '通知对手');
  await runSession(api, alice.token, 'run', loopPoints({ width: 200, height: 200 }));
  await runSession(api, bob.token, 'run', loopPoints({ width: 160, height: 160 }));

  const before = await api.ok('GET', '/notifications', { token: alice.token });
  assert.ok(before.unread >= 1);
  const lost = await api.ok('GET', '/me/lost', { token: alice.token });
  assert.ok(lost.items.length >= 1);
  assert.ok(lost.items[0].daysLeft >= 0 && lost.items[0].daysLeft <= 7);
  assert.ok(Array.isArray(lost.items[0].bbox));
  const all = await api.ok('POST', '/notifications/read-all', { token: alice.token });
  assert.ok(all.read >= 1);
  assert.equal(all.unread, 0);
  const after = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(after.unread, 0);
});

test('结算限流：第 7 次返回 SETTLE_RATE_LIMIT，幂等重放不重复计数', async (t) => {
  const env = await startTestServer();
  t.after(async () => { await env.close(); });
  const auth = await devLogin(env.api, '限流测试');
  let last = null;
  for (let i = 0; i < 6; i += 1) {
    last = await createFinished(env.api, auth.token);
  }
  // 已结束会话的幂等重放仍应成功。
  assert.equal((await env.api.raw('POST', `/sessions/${last.id}/finish`, {
    token: auth.token,
    body: {}
  })).status, 200);

  const created = await env.api.ok('POST', '/sessions', {
    token: auth.token,
    body: { sport: 'run' }
  });
  const blocked = await env.api.raw('POST', `/sessions/${created.session.id}/finish`, {
    token: auth.token,
    body: { endedAt: new Date().toISOString() }
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'SETTLE_RATE_LIMIT');
});
