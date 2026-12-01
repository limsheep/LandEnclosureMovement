#!/usr/bin/env node
/**
 * 服务端部署验收脚本（真实进程 + 真实 HTTP）。
 *
 * 两种模式：
 *   1. 默认（自起进程）：用随机端口和临时数据文件启动 src/server.js，
 *      跑完整业务流（登录 → 开始 → 上传 → 结算 → 视野 → 覆盖 → 通知 →
 *      账本 → 榜单 → 幂等 → 重启持久化），结束后删除临时数据。
 *   2. --base <url>：验证已经部署的实例（要求 ALLOW_DEV_AUTH=1）。
 *      只做只读检查 + 一次 too_short 会话，最后注销测试账号，不污染领地。
 *
 * 用法：
 *   node code/tools/verify-service.mjs
 *   node code/tools/verify-service.mjs --base http://192.168.3.15:8787/v1
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const serverEntry = path.join(repoRoot, 'code', 'server', 'src', 'server.js');

const M_PER_DEG_LAT = 111320;

function log(message) {
  console.log(`  ✓ ${message}`);
}

function fail(message) {
  throw new Error(message);
}

function metersToLngLat(x, y, origin) {
  const mLng = M_PER_DEG_LAT * Math.cos(origin.lat * Math.PI / 180);
  return [origin.lng + x / mLng, origin.lat + y / M_PER_DEG_LAT];
}

/** 矩形边框点（米制，相对原点，不含重复闭合点）。 */
function rectRing({ x0 = 0, y0 = 0, width = 200, height = 150, spacing = 10 }) {
  const corners = [
    [x0, y0],
    [x0 + width, y0],
    [x0 + width, y0 + height],
    [x0, y0 + height]
  ];
  const out = [];
  for (let edge = 0; edge < 4; edge++) {
    const [ax, ay] = corners[edge];
    const [bx, by] = corners[(edge + 1) % 4];
    const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / spacing));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  return out;
}

/** GeoPoint[]：末尾补回起点，时间从 startMs 起每 dtMs 一点。 */
function pointsFor(coords, { origin, startMs, dtMs = 1000, speed = 3, accuracy = 5 }) {
  return coords.concat([coords[0]]).map(([x, y], index) => {
    const [lng, lat] = metersToLngLat(x, y, origin);
    return {
      seq: index,
      lat,
      lng,
      altitude: null,
      accuracy,
      speed,
      t: new Date(startMs + index * dtMs).toISOString()
    };
  });
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function startServer({ port, dataFile }) {
  const child = spawn(process.execPath, [serverEntry], {
    cwd: path.join(repoRoot, 'code', 'server'),
    env: {
      ...process.env,
      PORT: String(port),
      DATA_FILE: dataFile,
      ALLOW_DEV_AUTH: '1'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const output = [];
  child.stdout.on('data', (chunk) => output.push(`[stdout] ${chunk}`));
  child.stderr.on('data', (chunk) => output.push(`[stderr] ${chunk}`));
  child.on('exit', (code, signal) => {
    output.push(`[exit] code=${code} signal=${signal}`);
  });
  return { child, output };
}

async function stopServer(instance) {
  if (!instance || instance.child.exitCode !== null) {
    return;
  }
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      instance.child.kill('SIGKILL');
      resolve();
    }, 5000);
    instance.child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    instance.child.kill('SIGTERM');
  });
}

async function waitHealth(base, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) {
        const body = await response.json();
        if (body.ok === true) {
          return;
        }
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`服务未在 ${timeoutMs}ms 内就绪：${lastError?.message ?? 'health 未返回 ok'}`);
}

async function api(base, method, apiPath, { token, body } = {}) {
  const headers = {};
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const response = await fetch(base + apiPath, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let parsed = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed };
}

async function expectOk(base, method, apiPath, options) {
  const result = await api(base, method, apiPath, options);
  assert.ok(
    result.status >= 200 && result.status < 300,
    `${method} ${apiPath} -> ${result.status} ${JSON.stringify(result.body)}`
  );
  return result.body;
}

async function devLogin(base, nickname) {
  const result = await expectOk(base, 'POST', '/auth/dev', { body: { nickname } });
  assert.equal(typeof result.token, 'string');
  assert.equal(result.user.nickname, nickname);
  return result;
}

async function runRectangleSession(base, token, origin, rect) {
  const points = pointsFor(rectRing(rect), {
    origin,
    startMs: Date.now() - 120000
  });
  const { session } = await expectOk(base, 'POST', '/sessions', {
    token,
    body: { sport: 'run' }
  });
  const upload = await expectOk(base, 'POST', `/sessions/${session.id}/points`, {
    token,
    body: { startSeq: 0, points }
  });
  assert.equal(upload.accepted, points.length, '上传点数应与发送点数一致');
  const finish = await expectOk(base, 'POST', `/sessions/${session.id}/finish`, {
    token,
    body: { endedAt: points[points.length - 1].t }
  });
  return { session, points, finish };
}

function bboxAround(origin, halfWidthM = 600) {
  const [minLng, minLat] = metersToLngLat(-halfWidthM, -halfWidthM, origin);
  const [maxLng, maxLat] = metersToLngLat(halfWidthM, halfWidthM, origin);
  return [minLng, minLat, maxLng, maxLat].join(',');
}

const ORIGIN = { lng: 120.15, lat: 30.28 };

async function verifySpawned() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'land-enclosure-verify-'));
  const dataFile = path.join(tmpDir, 'db.json');
  let instance = null;
  let base = null;

  try {
    const port = await freePort();
    base = `http://127.0.0.1:${port}/v1`;
    instance = startServer({ port, dataFile });
    await waitHealth(base);
    log(`真实进程已就绪：${base}`);

    // 健康检查与错误码
    const health = await expectOk(base, 'GET', '/health');
    assert.equal(health.ok, true);
    log('/v1/health 返回 { ok: true }');

    const unauthorized = await api(base, 'GET', '/me');
    assert.equal(unauthorized.status, 401);
    assert.equal(unauthorized.body.error.code, 'UNAUTHORIZED');
    log('未带 token 访问 /me 返回 401 UNAUTHORIZED');

    // 用户 A 圈地
    const alice = await devLogin(base, '验收甲');
    const notFound = await api(base, 'GET', '/nope', { token: alice.token });
    assert.equal(notFound.status, 404);
    log('未知路径返回 404 NOT_FOUND');
    const me0 = await expectOk(base, 'GET', '/me', { token: alice.token });
    assert.deepEqual(Object.keys(me0.layers).sort(), ['ride', 'run', 'walk']);
    assert.equal(me0.layers.run.areaM2, 0);
    log('开发登录 + GET /me：三层摘要存在且初始面积 0');

    const first = await runRectangleSession(base, alice.token, ORIGIN, {});
    assert.equal(first.finish.result, 'granted');
    assert.ok(first.finish.grantedAreaM2 > 27000 && first.finish.grantedAreaM2 < 33000,
      `首次结算面积异常：${first.finish.grantedAreaM2}`);
    assert.ok(first.finish.layerTotalM2 > 27000);
    log(`会话上传 ${first.points.length} 点，结算 granted，面积 ${Math.round(first.finish.grantedAreaM2)} m²`);

    const me1 = await expectOk(base, 'GET', '/me', { token: alice.token });
    assert.ok(me1.layers.run.areaM2 > 27000, '/me 跑步层面积应同步');
    assert.equal(me1.layers.ride.areaM2, 0);
    log('三层隔离：跑步层有面积，骑行 / 步行层为 0');

    const view1 = await expectOk(
      base, 'GET',
      `/territories?sport=run&bbox=${encodeURIComponent(bboxAround(ORIGIN))}&zoom=15`,
      { token: alice.token }
    );
    assert.equal(view1.territories.length, 1);
    assert.equal(view1.territories[0].owner.id, alice.user.id);
    assert.equal(view1.territories[0].geometry.type, 'MultiPolygon');
    log('视野查询返回 1 块 MultiPolygon 领地');

    // 用户 B 覆盖 50%
    const bob = await devLogin(base, '验收乙');
    const second = await runRectangleSession(base, bob.token, ORIGIN, {
      x0: 100, y0: 0, width: 200, height: 150
    });
    assert.equal(second.finish.result, 'granted');
    assert.ok(second.finish.transferredWholeCount === 0, '50% 覆盖不应整块划转');
    log('第二个用户覆盖 50%：结算 granted，非整块划转');

    const view2 = await expectOk(
      base, 'GET',
      `/territories?sport=run&bbox=${encodeURIComponent(bboxAround(ORIGIN))}&zoom=15`,
      { token: bob.token }
    );
    assert.equal(view2.territories.length, 2);
    const totalArea = view2.territories.reduce((sum, item) => sum + item.areaM2, 0);
    assert.ok(totalArea > 42000 && totalArea < 48000,
      `覆盖后总面积异常：${totalArea}`);
    log(`覆盖后视野内 2 块领地，总面积 ${Math.round(totalArea)} m²`);

    // A 的通知与账本
    const notifications = await expectOk(base, 'GET', '/notifications', { token: alice.token });
    assert.ok(notifications.unread >= 1);
    assert.ok(notifications.notifications.some((item) => item.sport === 'run'));
    log('被覆盖一方收到应用内通知');

    const ledger = await expectOk(base, 'GET', '/ledger?sport=run', { token: alice.token });
    const lost = ledger.entries.find((entry) => entry.event === 'partial_lost');
    assert.ok(lost, '账本应有 partial_lost 记录');
    assert.ok(lost.areaM2 > 13000 && lost.areaM2 < 17000,
      `partial_lost 面积异常：${lost.areaM2}`);
    log(`账本记录 partial_lost ${Math.round(lost.areaM2)} m²`);

    // 幂等：重复 finish 不重复发放
    const repeat = await expectOk(base, 'POST', `/sessions/${second.session.id}/finish`, {
      token: bob.token,
      body: { endedAt: second.points[second.points.length - 1].t }
    });
    assert.equal(repeat.result, second.finish.result);
    assert.equal(repeat.layerTotalM2, second.finish.layerTotalM2);
    const meBob = await expectOk(base, 'GET', '/me', { token: bob.token });
    assert.ok(meBob.layers.run.areaM2 > 29000 && meBob.layers.run.areaM2 < 31000,
      `重复 finish 后面积不应变化：${meBob.layers.run.areaM2}`);
    log('重复 finish 幂等，面积未重复累加');

    // 排行榜
    const board = await expectOk(base, 'GET', '/leaderboard?sport=run&scope=national', {
      token: bob.token
    });
    assert.ok(Array.isArray(board.entries) && board.entries.length >= 2);
    assert.ok(board.me !== null);
    log(`全国跑步榜 ${board.entries.length} 人，本人名次 ${board.me.rank}`);

    // 重启持久化
    await stopServer(instance);
    instance = startServer({ port, dataFile });
    await waitHealth(base);
    const meAfterRestart = await expectOk(base, 'GET', '/me', { token: alice.token });
    assert.ok(meAfterRestart.layers.run.areaM2 > 13000 && meAfterRestart.layers.run.areaM2 < 17000,
      `重启后 A 面积异常：${meAfterRestart.layers.run.areaM2}`);
    const viewAfterRestart = await expectOk(
      base, 'GET',
      `/territories?sport=run&bbox=${encodeURIComponent(bboxAround(ORIGIN))}&zoom=15`,
      { token: alice.token }
    );
    assert.equal(viewAfterRestart.territories.length, 2);
    log('进程重启后 Token 与领地几何从 JSON 快照恢复');

    // 清理测试账号
    const deletedA = await api(base, 'DELETE', '/me', { token: alice.token });
    const deletedB = await api(base, 'DELETE', '/me', { token: bob.token });
    assert.equal(deletedA.status, 204);
    assert.equal(deletedB.status, 204);
    log('注销测试账号成功');
  } finally {
    await stopServer(instance);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function verifyDeployed(base) {
  base = base.replace(/\/+$/, '');
  assert.match(base, /\/v1$/, '--base 必须以 /v1 结尾，例如 http://127.0.0.1:8787/v1');

  const health = await expectOk(base, 'GET', '/health');
  assert.equal(health.ok, true);
  log(`${base}/health 返回 { ok: true }`);

  const unauthorized = await api(base, 'GET', '/me');
  assert.equal(unauthorized.status, 401);
  log('鉴权生效：未带 token 返回 401');

  const user = await devLogin(base, '部署验收');
  const me = await expectOk(base, 'GET', '/me', { token: user.token });
  assert.deepEqual(Object.keys(me.layers).sort(), ['ride', 'run', 'walk']);
  log('开发登录 / GET /me 正常（要求 ALLOW_DEV_AUTH=1）');

  const { session } = await expectOk(base, 'POST', '/sessions', {
    token: user.token,
    body: { sport: 'run' }
  });
  const finish = await expectOk(base, 'POST', `/sessions/${session.id}/finish`, {
    token: user.token,
    body: { endedAt: new Date().toISOString() }
  });
  assert.equal(finish.result, 'too_short');
  log('开始 / 结束短会话返回 too_short（规则链路正常）');

  const deleted = await api(base, 'DELETE', '/me', { token: user.token });
  assert.equal(deleted.status, 204);
  log('注销临时账号，未留下测试数据');
}

async function main() {
  const args = process.argv.slice(2);
  const baseIndex = args.indexOf('--base');
  console.log('圈地运动服务端 · 部署验收');
  if (baseIndex >= 0) {
    const base = args[baseIndex + 1];
    if (!base) {
      fail('--base 需要一个 URL，例如 --base http://127.0.0.1:8787/v1');
    }
    await verifyDeployed(base);
  } else {
    await verifySpawned();
  }
  console.log('\n全部通过。');
}

main().catch((error) => {
  console.error(`\n验收失败：${error.stack ?? error.message}`);
  process.exitCode = 1;
});
