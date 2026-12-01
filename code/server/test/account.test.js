import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertAreaClose,
  devLogin,
  getMe,
  listTerritories,
  loopPoints,
  runSession,
  startTestServer,
  bboxString
} from './helpers.js';
import { createStore } from '../src/store.js';

const tmpDir = fileURLToPath(new URL('./.tmp', import.meta.url));

test('JSON 快照原子写入后可以重新加载', async (t) => {
  await fs.promises.mkdir(tmpDir, { recursive: true });
  const filePath = path.join(tmpDir, `db-${process.pid}-${Date.now()}.json`);
  t.after(async () => {
    await fs.promises.rm(filePath, { force: true });
  });

  const env = await startTestServer({ filePath });
  const user = await devLogin(env.api, '持久化者');
  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const result = await runSession(env.api, user.token, 'run', points);
  assert.equal(result.finish.result, 'granted');
  await env.close();

  assert.ok(fs.existsSync(filePath));
  const reloaded = createStore({ filePath });
  assert.ok(reloaded.getUser(user.user.id));
  assert.equal(reloaded.territoriesForUser(user.user.id, 'run').length, 1);
  assert.equal(reloaded.listLedger(user.user.id, { sport: 'run' }).length >= 1, true);
  const territory = reloaded.territoriesForUser(user.user.id, 'run')[0];
  assertAreaClose(territory.areaM2, 30000, 0.03, '重载面积');
});

test('注销账号：领地/轨迹/账本删除，历史通知昵称显示已注销用户', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const alice = await devLogin(api, '留存阿甲');
  const bob = await devLogin(api, '注销阿乙');

  await runSession(api, alice.token, 'run', loopPoints({ width: 300, height: 200, spacing: 10 }));
  const bobRun = await runSession(
    api, bob.token, 'run',
    loopPoints({ x0: 200, width: 200, height: 200, spacing: 10 })
  );
  assert.equal(bobRun.finish.result, 'granted');

  const before = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(before.notifications[0].counterPartyNickname, '注销阿乙');

  const deleted = await api.raw('DELETE', '/me', { token: bob.token });
  assert.equal(deleted.status, 204);
  assert.equal((await api.raw('GET', '/me', { token: bob.token })).status, 401);

  const notifications = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(notifications.notifications.length, 1);
  assert.equal(notifications.notifications[0].counterPartyNickname, '已注销用户');

  const ledger = await api.ok('GET', '/ledger?sport=run', { token: alice.token });
  const lost = ledger.entries.find((entry) => entry.event === 'partial_lost');
  assert.ok(lost);
  assert.equal(lost.counterPartyNickname, '已注销用户');

  const meAlice = await getMe(api, alice.token);
  assertAreaClose(meAlice.layers.run.areaM2, 40000, 0.03, 'A 剩余');

  const territories = await listTerritories(api, alice.token, 'run', bboxString());
  assert.equal(territories.territories.length, 1);
  assert.equal(territories.territories[0].owner.id, alice.user.id);

  const board = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: alice.token
  });
  assert.equal(board.entries.length, 1);
  assert.equal(board.entries[0].user.id, alice.user.id);
});
