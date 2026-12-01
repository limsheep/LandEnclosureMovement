/**
 * 体验流程 · 真实进程启动与发布配置（EXP-REL-01 ~ EXP-REL-03）
 *
 * 用 `node src/server.js` 起进程，验证部署入口本身可用、数据能持久化、
 * 生产模式不开放开发登录。发布门禁会跑这组用例。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { login, startServerProcess } from '../lib/server.mjs';
import { TMP_DIR } from '../lib/paths.mjs';
import {
  assertAreaClose,
  bboxString,
  loopPoints,
  runSession,
  startSession
} from '../lib/track.mjs';

test('EXP-REL-01 真实进程：健康检查与开发登录可用', async (t) => {
  const env = await startServerProcess({ name: 'boot' });
  t.after(async () => {
    await env.cleanup();
  });

  const health = await env.api.ok('GET', '/health');
  assert.deepEqual(health, { ok: true });

  const user = await login(env.api, '启动检查');
  assert.match(user.token, /^[0-9a-f]{64}$/);
  const me = await env.api.ok('GET', '/me', { token: user.token });
  assert.equal(me.user.nickname, '启动检查');

  // 进行中的会话也会写到临时数据文件。
  const session = await startSession(env.api, user.token, 'run');
  assert.equal(session.status, 'active');
  assert.ok(fs.existsSync(env.dataFile), `数据文件应写入 ${env.dataFile}`);
});

test('EXP-REL-02 重启后数据仍在：账号、领地与记录都被恢复', async (t) => {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(TMP_DIR, 'persist-'));
  const dataFile = path.join(workDir, 'db.json');
  t.after(() => {
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const first = await startServerProcess({ name: 'persist-a', dataFile });
  const user = await login(first.api, '重启检查');
  await runSession(first.api, user.token, 'run', loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { speed: 3, dtMs: 3330 }
  ));
  await first.stop();
  await first.cleanup();

  const second = await startServerProcess({ name: 'persist-b', dataFile });
  t.after(async () => {
    await second.cleanup();
  });

  const me = await second.api.ok('GET', '/me', { token: user.token });
  assert.equal(me.user.id, user.user.id);
  assertAreaClose(me.layers.run.areaM2, 30000, 0.03);
  assert.equal(me.layers.run.territoryCount, 1);
  const sessions = await second.api.ok('GET', '/sessions', { token: user.token });
  assert.equal(sessions.sessions.length, 1);

  const map = await second.api.ok(
    'GET',
    `/territories?sport=run&bbox=${encodeURIComponent(bboxString())}&zoom=13`,
    { token: user.token }
  );
  assert.equal(map.territories.length, 1);
});

test('EXP-REL-03 生产模式：健康可用、开发登录关闭', async (t) => {
  const env = await startServerProcess({ name: 'prod-mode', allowDevAuth: false });
  t.after(async () => {
    await env.cleanup();
  });

  const health = await env.api.ok('GET', '/health');
  assert.deepEqual(health, { ok: true });

  const dev = await env.api.raw('POST', '/auth/dev', { body: { nickname: '不该成功' } });
  assert.equal(dev.status, 404);
  assert.equal(dev.body.error.code, 'NOT_FOUND');
});
