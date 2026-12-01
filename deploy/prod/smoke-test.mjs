#!/usr/bin/env node
/**
 * 生产环境冒烟验收：对已部署的公网服务跑一遍真实业务链路。
 *
 *   node deploy/prod/smoke-test.mjs [base]
 *   node deploy/prod/smoke-test.mjs http://120.25.102.120/v1
 *
 * 覆盖：健康检查、开发登录已关闭、华为登录建号、/me、开始运动、批量上传、
 * finish 结算（授予 120m×120m 正方形）、领地视野、账本、榜单、注销清理。
 * 全过程只用临时账号，结束时 DELETE /me 删除，不留下数据。
 */

const base = (process.argv[2] ?? 'http://120.25.102.120/v1').replace(/\/+$/, '');

let token = null;
let failures = 0;

function step(name, ok, detail = '') {
  const mark = ok ? 'PASS' : 'FAIL';
  if (!ok) failures++;
  console.log(`  [${mark}] ${name}${detail ? `  ${detail}` : ''}`);
}

async function call(method, path, body, { auth = true, expect } = {}) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (auth && token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* 非 JSON */ }
  if (expect !== undefined && res.status !== expect) {
    throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
  }
  return { status: res.status, json, text };
}

/** 120m × 120m 正方形，每 5m 一个点，2.6 m/s，全程约 185s。 */
function squareTrack(centerLat = 30.2741, centerLng = 120.1551) {
  const side = 120;
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((centerLat * Math.PI) / 180);
  const dLat = side / mPerDegLat;
  const dLng = side / mPerDegLng;
  const speedMs = 2.6;
  const stepM = 5;
  const perSide = Math.round(side / stepM);

  const corners = [
    [0, 0],
    [0, dLng],
    [dLat, dLng],
    [dLat, 0],
    [0, 0]
  ];
  const coords = [];
  for (let i = 0; i < corners.length - 1; i++) {
    const [aLat, aLng] = corners[i];
    const [bLat, bLng] = corners[i + 1];
    for (let s = 0; s < perSide; s++) {
      const r = s / perSide;
      coords.push([aLat + (bLat - aLat) * r, aLng + (bLng - aLng) * r]);
    }
  }
  coords.push(corners[0]);

  const startMs = Date.now() - Math.round((coords.length - 1) * (stepM / speedMs) * 1000);
  return coords.map(([dLat2, dLng2], i) => ({
    seq: i,
    lat: centerLat + dLat2,
    lng: centerLng + dLng2,
    altitude: null,
    accuracy: 5,
    speed: speedMs,
    t: new Date(startMs + Math.round(i * (stepM / speedMs) * 1000)).toISOString()
  }));
}

async function main() {
  console.log(`base = ${base}`);

  console.log('\n1. 健康检查');
  const health = await call('GET', '/health', undefined, { auth: false, expect: 200 });
  step('GET /health 200 ok:true', health.json?.ok === true, JSON.stringify(health.json));

  const dev = await call('POST', '/auth/dev', { nickname: '冒烟' }, { auth: false });
  const devEnabled = dev.status === 200;
  step('POST /auth/dev 生产关闭', dev.status === 404, `status=${dev.status}`);

  console.log('\n2. 登录与账号');
  const code = `smoke-${Date.now()}`;
  const unsigned = await call('POST', '/auth/huawei',
    { code, nickname: '部署验收' }, { auth: false });
  step('未签名 / 无 idToken 的华为登录被拒绝',
    unsigned.status === 401 && unsigned.json?.error?.code === 'AUTH_FAILED',
    `status=${unsigned.status}`);

  const suppliedIdToken = process.env.SMOKE_HUAWEI_ID_TOKEN ?? '';
  if (suppliedIdToken.length > 0) {
    const login = await call('POST', '/auth/huawei',
      { code, idToken: suppliedIdToken, nickname: '部署验收' }, { auth: false, expect: 200 });
    token = login.json.token;
    step('华为 idToken 登录签发 token', typeof token === 'string' && token.length > 0);
    step('返回用户昵称', login.json.user?.nickname === '部署验收');
  } else if (devEnabled) {
    const login = await call('POST', '/auth/dev',
      { nickname: '部署验收' }, { auth: false, expect: 200 });
    token = login.json.token;
    step('开发登录可用（ALLOW_DEV_AUTH=1）', typeof token === 'string' && token.length > 0);
  } else {
    console.log('  [SKIP] 未提供 SMOKE_HUAWEI_ID_TOKEN，且开发登录关闭；跳过后续业务链路。');
    console.log('  如需完整冒烟，请从 App 登录后导出一次真实 idToken，或用本地 ALLOW_DEV_AUTH=1 服务。');
    console.log(failures > 0 ? `\n✗ ${failures} 项失败` : '\n✓ 基础检查通过');
    process.exit(failures > 0 ? 1 : 0);
  }

  const me = await call('GET', '/me', undefined, { expect: 200 });
  step('GET /me 三层摘要齐全',
    ['run', 'ride', 'walk'].every((s) => me.json.layers?.[s] !== undefined),
    Object.keys(me.json.layers ?? {}).join(','));

  console.log('\n3. 一次完整运动');
  const session = await call('POST', '/sessions', { sport: 'run' }, { expect: 200 });
  const sessionId = session.json.session.id;
  step('POST /sessions 创建会话', Boolean(sessionId), sessionId);

  const points = squareTrack();
  for (let i = 0; i < points.length; i += 20) {
    const batch = points.slice(i, i + 20);
    const r = await call('POST', `/sessions/${sessionId}/points`,
      { startSeq: i, points: batch }, { expect: 200 });
    if (r.json.accepted !== batch.length) {
      throw new Error(`批次 ${i} 只接受 ${r.json.accepted}/${batch.length} 个点`);
    }
  }
  step('POST /sessions/:id/points 上传', true, `${points.length} 点`);

  const finish = await call('POST', `/sessions/${sessionId}/finish`, {}, { expect: 200 });
  const f = finish.json;
  step('finish 发放领地 granted', f.result === 'granted', `result=${f.result} reason=${f.reason ?? '-'}`);
  const area = f.grantedAreaM2 ?? 0;
  step('发放面积接近 14400 m²', area > 12000 && area < 17000, `${area.toFixed(1)} m²`);
  step('几何为 MultiPolygon', f.geometry?.type === 'MultiPolygon');

  console.log('\n4. 查询链路');
  const bbox = `${points[0].lng - 0.01},${points[0].lat - 0.01},${points[0].lng + 0.01},${points[0].lat + 0.01}`;
  const terr = await call('GET',
    `/territories?sport=run&bbox=${bbox}&zoom=15`, undefined, { expect: 200 });
  step('GET /territories 能看到新领地',
    Array.isArray(terr.json.territories) && terr.json.territories.length >= 1,
    `${terr.json.territories?.length} 块`);

  const ledger = await call('GET', '/ledger?sport=run', undefined, { expect: 200 });
  step('GET /ledger 有 gain 记录',
    Array.isArray(ledger.json.entries) && ledger.json.entries.some((e) => e.event === 'gain'));

  const board = await call('GET', '/leaderboard?sport=run&scope=national', undefined, { expect: 200 });
  step('GET /leaderboard 返回榜单', Array.isArray(board.json.entries));

  const notif = await call('GET', '/notifications', undefined, { expect: 200 });
  step('GET /notifications 正常', Array.isArray(notif.json.notifications));

  const me2 = await call('GET', '/me', undefined, { expect: 200 });
  const runLayer = me2.json.layers?.run ?? {};
  step('/me 跑步层已记账领地面积', (runLayer.areaM2 ?? 0) > 12000 && runLayer.territoryCount === 1,
    `${runLayer.areaM2 ?? 0} m² / ${runLayer.territoryCount ?? 0} 块`);

  console.log('\n5. 清理');
  const del = await call('DELETE', '/me', undefined, { expect: 204 });
  step('DELETE /me 注销临时账号', del.status === 204);

  console.log('');
  if (failures > 0) {
    console.log(`✗ ${failures} 项失败`);
    process.exit(1);
  }
  console.log('✓ 全部通过');
}

main().catch((error) => {
  console.error(`\n✗ 冒烟测试中断：${error.message}`);
  process.exit(1);
});
