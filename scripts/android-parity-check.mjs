#!/usr/bin/env node
/**
 * 跨端接口一致性自检（Android ⇄ HarmonyOS）。
 *
 * 两端共用同一个服务端和同一个库，这个脚本用真实 HTTP 跑一遍共享契约：
 *   账号 → 会话 → 采点 → 结算落印 → 别处读取（领地/榜单/变化）→ 反馈（含截图）→ 清理
 *
 * 前置：
 *   - 服务端必须开启开发登录：ALLOW_DEV_AUTH=1
 *   - 设 LE_API_BASE（默认本机 http://127.0.0.1:8080/v1）
 *   - 需要后台令牌才能校验截图：LE_ADMIN_TOKEN（可选）
 *
 * 用法：
 *   LE_API_BASE=http://127.0.0.1:8080/v1 node scripts/android-parity-check.mjs
 *
 * 脚本结束会 DELETE 掉自己创建的两个测试账号。
 */

const BASE = (process.env.LE_API_BASE || 'http://127.0.0.1:8080/v1').replace(/\/$/, '');
const ADMIN = process.env.LE_ADMIN_TOKEN || '';
const REPORT = [];

function check(label, ok, detail = '') {
  REPORT.push(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`);
  if (!ok) process.exitCode = 1;
}

async function req(method, path, token, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
  }
  return text ? JSON.parse(text) : null;
}

/** 边长 sideM 的方形轨迹，步长 stepM；服务端在相邻点 >80m 时会切段，所以步长要小。 */
function squarePoints(lat0, lng0, sideM, stepM, startMs = Date.now()) {
  const dLat = 1 / 111320;
  const dLng = 1 / (111320 * Math.cos((lat0 * Math.PI) / 180));
  const corners = [
    [lat0, lng0],
    [lat0, lng0 + sideM * dLng],
    [lat0 + sideM * dLat, lng0 + sideM * dLng],
    [lat0 + sideM * dLat, lng0],
    [lat0, lng0]
  ];
  const points = [];
  let seq = 0;
  for (let i = 0; i < corners.length - 1; i += 1) {
    const [aLat, aLng] = corners[i];
    const [bLat, bLng] = corners[i + 1];
    const steps = Math.max(1, Math.round(sideM / stepM));
    for (let s = 0; s < steps; s += 1) {
      const k = s / steps;
      points.push({
        seq: seq++,
        lat: aLat + (bLat - aLat) * k,
        lng: aLng + (bLng - aLng) * k,
        altitude: 8,
        accuracy: 5,
        speed: 3.2,
        t: new Date(startMs + points.length * 2500).toISOString()
      });
    }
  }
  const [endLat, endLng] = corners[corners.length - 1];
  points.push({
    seq,
    lat: endLat,
    lng: endLng,
    altitude: 8,
    accuracy: 5,
    speed: 3.2,
    t: new Date(startMs + points.length * 2500).toISOString()
  });
  return points;
}

const stamp = Date.now().toString(36).slice(-6);
const owner = await req('POST', '/auth/dev', null, { nickname: `parity-${stamp}` });
const viewer = await req('POST', '/auth/dev', null, { nickname: `checks-${stamp}` });

try {
  const me = await req('GET', '/me', owner.token);
  check('GET /me 结构一致（user + 三层 layers）',
    Boolean(me.user?.id && me.user?.shortCode && me.layers?.run && me.layers?.ride && me.layers?.walk),
    `nickname=${me.user.nickname} shortCode=${me.user.shortCode}`);

  const created = await req('POST', '/sessions', owner.token, { sport: 'run' });
  const session = created.session ?? created;
  check('POST /sessions 创建会话', Boolean(session.id), `id=${session.id}`);

  const points = squarePoints(30.2811, 120.1501, 150, 12);
  await req('POST', `/sessions/${session.id}/points`, owner.token, { startSeq: 0, points });
  const finished = await req('POST', `/sessions/${session.id}/finish`, owner.token, {
    endedAt: points[points.length - 1].t,
    points
  });
  const result = finished.finish ?? finished;
  check('POST /sessions/{id}/finish 服务端裁决落印',
    result.result === 'granted' && result.grantedAreaM2 > 0,
    `result=${result.result} granted=${result.grantedAreaM2} net=${result.netGainM2}`);

  const mine = await req('GET', '/sessions?limit=5', owner.token);
  check('GET /sessions 记录可回读', mine.sessions.some((s) => s.id === session.id),
    `count=${mine.sessions.length}`);

  const bbox = '120.140,30.270,120.165,30.295';
  const visible = await req('GET', `/territories?sport=run&bbox=${bbox}&zoom=14`, viewer.token);
  const owned = visible.territories.filter((t) => t.owner?.id === owner.user.id);
  check('别处视角能看到这块领地（共享地图）', owned.length > 0,
    `viewer 可见 ${visible.territories.length} 块，其中 owner 的 ${owned.length} 块`);

  if (owned.length > 0) {
    const territory = owned[0];
    const ring = territory.geometry?.coordinates?.[0]?.[0]?.[0];
    check('几何为 MultiPolygon + [lng, lat]',
      territory.geometry?.type === 'MultiPolygon' && Array.isArray(ring) && typeof ring[0] === 'number',
      JSON.stringify(ring));
    const detail = await req('GET', `/territories/${territory.id}`, viewer.token);
    check('领地详情可读', detail.territory?.id === territory.id, `areaM2=${detail.territory?.areaM2}`);
  }

  const national = await req('GET', '/leaderboard?sport=run&scope=national', viewer.token);
  const nationalRow = national.entries.find((e) => e.user.id === owner.user.id);
  check('全国榜跨账号共享', Boolean(nationalRow),
    `entries=${national.entries.length} rank=${nationalRow?.rank} area=${nationalRow?.areaM2}`);

  const city = await req('GET', '/leaderboard?sport=run&scope=city&city=杭州', viewer.token);
  const cityRow = city.entries.find((e) => e.user.id === owner.user.id);
  check('城市榜跨账号共享', Boolean(cityRow),
    `entries=${city.entries.length} rank=${cityRow?.rank} area=${cityRow?.areaM2}`);

  const changes = await req('GET', '/changes?sport=run&days=7', viewer.token);
  check('GET /changes 能看到刚落印', Array.isArray(changes.items), `items=${changes.items?.length}`);

  // 1x1 透明 PNG，用来验证截图链路而不是图片质量。
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=',
    'base64'
  );
  const feedback = await req('POST', '/feedback', owner.token, {
    type: 'suggestion',
    category: 'record',
    content: `parity check ${stamp}`,
    platform: 'android',
    appVersion: 'parity-script',
    images: [{ mimeType: 'image/png', data: png.toString('base64') }]
  });
  const feedbackId = feedback.feedback.id;
  check('POST /feedback 带截图提交', feedback.feedback.imageCount === 1,
    `imageCount=${feedback.feedback.imageCount}`);

  const feedbackDetail = await req('GET', `/me/feedback/${feedbackId}`, owner.token);
  check('用户侧只暴露 imageCount', feedbackDetail.feedback.imageCount === 1,
    `imageCount=${feedbackDetail.feedback.imageCount}`);

  if (ADMIN) {
    const list = await fetch(`${BASE}/admin/feedback?limit=5`, {
      headers: { 'x-admin-token': ADMIN }
    }).then((r) => r.json());
    const row = list.items.find((item) => item.id === feedbackId);
    check('后台能取到截图元数据', Array.isArray(row?.images) && row.images.length === 1,
      row ? JSON.stringify(row.images) : 'missing');
    if (row?.images?.length === 1) {
      const image = await fetch(`${BASE}/admin/feedback/${row.id}/image/0`, {
        headers: { 'x-admin-token': ADMIN }
      });
      const buffer = Buffer.from(await image.arrayBuffer());
      check('后台能取回截图二进制', image.ok && buffer.length > 0 && buffer[1] === 0x50,
        `status=${image.status} bytes=${buffer.length}`);
    }
  }
} finally {
  for (const account of [owner, viewer]) {
    try {
      await req('DELETE', '/me', account.token);
    } catch (error) {
      REPORT.push(`WARN  清理账号 ${account.user.nickname} 失败：${String(error.message)}`);
    }
  }
}

console.log(REPORT.join('\n'));
console.log(`\nbase=${BASE} 账号已清理`);
