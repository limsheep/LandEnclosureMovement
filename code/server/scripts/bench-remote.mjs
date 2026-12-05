#!/usr/bin/env node
/**
 * 公网端到端压测：直连已部署的 /v1，跑 N 次「建会话 → 一次传完 2000 点 → finish」。
 *
 * 用法：
 *   node scripts/bench-remote.mjs --base https://120-25-102-120.sslip.io/v1 --runs 3
 *   node scripts/bench-remote.mjs --base <url> --runs 3 --token <已有 token>
 *
 * 说明：
 * - 不带 --token 时用 POST /auth/dev 建临时账号（仅当服务端 ALLOW_DEV_AUTH=1 可用），
 *   跑完自动 DELETE /me 清理，不会污染真实账号；
 * - 只打印耗时统计，不打印 token。
 */

import { performance } from 'node:perf_hooks';

const args = { base: '', runs: 3, token: '', sport: 'run', points: 2000, deleteUser: true };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  const key = argv[i];
  const value = argv[i + 1];
  if (key === '--base' && value) { args.base = value.replace(/\/+$/, ''); i += 1; }
  else if (key === '--runs' && value) { args.runs = Math.max(1, Number(value)); i += 1; }
  else if (key === '--token' && value) { args.token = value; i += 1; }
  else if (key === '--sport' && value) { args.sport = value; i += 1; }
  else if (key === '--points' && value) { args.points = Math.max(100, Number(value)); i += 1; }
  else if (key === '--keep-user') { args.deleteUser = false; }
  else if (key === '--help' || key === '-h') {
    console.log('用法: node scripts/bench-remote.mjs --base <url> [--runs 3] [--token tok] [--points 2000]');
    process.exit(0);
  }
}

if (args.base.length === 0) {
  console.error('缺少 --base');
  process.exit(1);
}

const ORIGIN = { lng: 120.15, lat: 30.28 };
const M_PER_DEG_LAT = 111111;
const M_PER_DEG_LNG = 111320 * Math.cos(ORIGIN.lat * Math.PI / 180);

function toLngLat(xM, yM) {
  return [ORIGIN.lng + xM / M_PER_DEG_LNG, ORIGIN.lat + yM / M_PER_DEG_LAT];
}

/** 与测试工具同一条 500 m 方环，按 1 m 一个点铺满。 */
function loopPoints(count) {
  const side = 500;
  const ring = [];
  const step = 1;
  for (let x = 0; x < side; x += step) ring.push([x, 0]);
  for (let y = 0; y < side; y += step) ring.push([side, y]);
  for (let x = side; x > 0; x -= step) ring.push([x, side]);
  for (let y = side; y > 0; y -= step) ring.push([0, y]);
  const coords = ring.concat([ring[0]]);
  const picked = [];
  for (let i = 0; i < count; i += 1) {
    picked.push(coords[Math.floor(i * (coords.length - 1) / Math.max(1, count - 1))]);
  }
  return picked;
}

async function request(method, path, { token, body } = {}) {
  const headers = { accept: 'application/json' };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const response = await fetch(args.base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!response.ok) {
    const message = parsed && parsed.error ? parsed.error.message : `HTTP ${response.status}`;
    throw new Error(`${method} ${path} -> ${response.status} ${message}`);
  }
  return parsed;
}

function buildPoints(sport) {
  const coords = loopPoints(args.points);
  const startMs = Date.now() - 1200000;
  return coords.map(([xM, yM], index) => {
    const [lng, lat] = toLngLat(xM, yM);
    return {
      seq: index,
      lat,
      lng,
      altitude: null,
      accuracy: 5,
      // 上报速度按「1 m 一个点、1 s 一个点」的真实位移给，避免速度带外被判 speed。
      speed: sport === 'ride' ? 5 : 1,
      t: new Date(startMs + index * 1000).toISOString()
    };
  });
}

async function login() {
  if (args.token.length > 0) {
    return { token: args.token, owned: false };
  }
  const nickname = `perf-tls-${Math.random().toString(36).slice(2, 8)}`;
  const auth = await request('POST', '/auth/dev', { body: { nickname } });
  return { token: auth.token, owned: true };
}

const points = buildPoints(args.sport);
const runs = [];
let token = '';
let owned = false;
try {
  for (let run = 0; run < args.runs; run += 1) {
    if (run === 0 || !owned) {
      const session = await login();
      token = session.token;
      owned = owned || session.owned;
    }
    const started = performance.now();
    const created = await request('POST', '/sessions', { token, body: { sport: args.sport } });
    const sessionId = created.session.id;
    await request('POST', `/sessions/${sessionId}/points`, {
      token,
      body: { startSeq: 0, points }
    });
    const uploadDone = performance.now();
    const finished = await request('POST', `/sessions/${sessionId}/finish`, {
      token,
      body: { endedAt: points[points.length - 1].t }
    });
    const done = performance.now();
    runs.push({
      totalMs: Number((done - started).toFixed(1)),
      finishMs: Number((done - uploadDone).toFixed(1)),
      result: finished.result
    });
    if (finished.result !== 'granted') {
      console.error(`run ${run}: result=${finished.result} reason=${finished.reason}`);
    }
  }
} finally {
  if (owned && args.deleteUser) {
    try {
      await request('DELETE', '/me', { token });
    } catch (error) {
      console.error('清理临时账号失败：' + error.message);
    }
  }
}

const totals = runs.map((item) => item.totalMs).sort((a, b) => a - b);
const finishes = runs.map((item) => item.finishMs).sort((a, b) => a - b);
const pick = (list, q) => list[Math.min(list.length - 1, Math.floor(list.length * q))];
console.log(JSON.stringify({
  base: args.base,
  points: points.length,
  runs: runs.length,
  results: runs.map((item) => item.result),
  totalP50Ms: pick(totals, 0.5),
  totalP90Ms: pick(totals, 0.9),
  totalMaxMs: totals[totals.length - 1],
  finishP50Ms: pick(finishes, 0.5),
  finishP90Ms: pick(finishes, 0.9),
  passP90: pick(totals, 0.9) <= 1500
}, null, 2));
