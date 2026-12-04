/**
 * 体验流程 · 版本信息（EXP-VERSION-01 ~ EXP-VERSION-02）
 *
 * 1.1.1 起版本是单一来源：/v1/version 供客户端、后台和反馈排查使用。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../lib/server.mjs';

async function withServer(t) {
  const env = await startServer();
  t.after(async () => {
    await env.close();
  });
  return env;
}

test('EXP-VERSION-01 /v1/version 返回语义化版本、构建号与 changelog', async (t) => {
  const { api } = await withServer(t);
  const version = await api.ok('GET', '/version');
  assert.match(version.versionName, /^\d+\.\d+\.\d+$/);
  assert.ok(Number.isInteger(version.versionCode) && version.versionCode > 0);
  assert.ok(Number.isInteger(version.buildNumber) && version.buildNumber > 0);
  assert.ok(Date.parse(version.updatedAt) > 0);
  assert.ok(Array.isArray(version.changelog));
  assert.ok(version.changelog.length > 0);
});

test('EXP-VERSION-02 changelog 最新一条与当前版本一致，条目含日期与说明', async (t) => {
  const { api } = await withServer(t);
  const version = await api.ok('GET', '/version');
  const latest = version.changelog[0];
  assert.equal(latest.version, version.versionName);
  assert.equal(latest.versionCode, version.versionCode);
  assert.match(latest.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(latest.notes) && latest.notes.length > 0);
  for (const entry of version.changelog.slice(0, 5)) {
    assert.match(entry.version, /^\d+\.\d+\.\d+$/);
    assert.ok(Array.isArray(entry.notes));
  }
});
