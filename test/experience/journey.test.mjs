/**
 * 体验流程 · 首次使用到圈地完成（EXP-JOURNEY-01 ~ 03）
 *
 * 一条真实 HTTP 链路：登录 → 空地图 → 开始 → 上传 → 结算 → 地图/记录/榜单
 * → 放弃领地。断言的是用户在界面上能看到的结果，而不是内部函数。
 * 每个用例独立起服务，避免数据互相影响。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  assertAreaClose,
  bboxString,
  getMe,
  listTerritories,
  loopPoints,
  runSession
} from '../lib/track.mjs';

async function withServer(t) {
  const env = await startServer();
  t.after(async () => {
    await env.close();
  });
  return env;
}

test('EXP-JOURNEY-01 首次使用：登录后有空的跑步层，闭环后只增加跑步领地', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '林晓');

  const empty = await getMe(api, user.token);
  assert.equal(empty.user.id, user.user.id);
  assert.equal(empty.user.nickname, '林晓');
  assert.match(empty.user.shortCode, /^[A-Z0-9]{6}$/);
  for (const sport of ['run', 'ride', 'walk']) {
    assert.equal(empty.layers[sport].areaM2, 0);
    assert.equal(empty.layers[sport].territoryCount, 0);
    assert.equal(empty.layers[sport].sessionCount, 0);
  }
  assert.equal(empty.city, null);
  assert.equal((await listTerritories(api, user.token, 'run', bboxString())).territories.length, 0);

  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const { session, finish } = await runSession(api, user.token, 'run', points);

  assert.equal(session.status, 'active');
  assert.equal(finish.result, 'granted');
  assert.equal(finish.geometry.type, 'MultiPolygon');
  assertAreaClose(finish.grantedAreaM2, 30000, 0.03, '本次圈住');
  assertAreaClose(finish.netGainM2, 30000, 0.03, '净增');
  assertAreaClose(finish.layerTotalM2, 30000, 0.03, '跑步领地总值');
  assert.equal(finish.gainedFromOthersM2, 0);
  assert.equal(finish.transferredWholeCount, 0);
  assert.equal(finish.reason, null);
  // 落印面板要用的两个数：影响领地数（0）与赛后赛季分/名次
  assert.equal(finish.affectedTerritoryCount, 0);
  assert.ok(finish.seasonPoints > 0, '首次发放应记赛季分');
  assert.equal(finish.seasonRank, 1);
  assert.ok(finish.seasonTotal >= 1);

  const cityStamps = await api.ok('GET', '/me/city/stamps', { token: user.token });
  assert.equal(cityStamps.total, 1, '落印后应有一枚城市印章');
  assert.equal(cityStamps.cities[0].city, '杭州');
  assertAreaClose(cityStamps.cities[0].areaM2, 30000, 0.03, '城市印章面积');

  const weekly = await api.ok('GET', '/me/city/weekly', { token: user.token });
  assert.ok(weekly.weekId.length > 0);
  const hzWeek = weekly.cities.find((row) => row.city === '杭州');
  assert.ok(hzWeek !== undefined, '本周城市周报应包含杭州');
  assertAreaClose(hzWeek.gainedM2, 30000, 0.05, '本周新增');
  assert.equal(hzWeek.sessionCount, 1);

  const me = await getMe(api, user.token);
  assertAreaClose(me.layers.run.areaM2, 30000, 0.03, '跑步层');
  assert.equal(me.layers.run.territoryCount, 1);
  assert.equal(me.layers.run.closedCount, 1);
  assert.equal(me.layers.run.sessionCount, 1);
  assert.equal(me.layers.ride.areaM2, 0);
  assert.equal(me.layers.walk.areaM2, 0);
  assert.equal(me.city, '杭州');

  const map = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(map.territories.length, 1);
  assert.equal(map.truncated, false);
  assert.equal(map.territories[0].owner.id, user.user.id);
  assertAreaClose(map.territories[0].areaM2, 30000, 0.03, '地图领地');
});

test('EXP-JOURNEY-02 结算后：记录、领地详情、城市榜与我的统计一致', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '周宁');
  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const { session, finish } = await runSession(api, user.token, 'run', points);

  const sessions = await api.ok('GET', '/sessions?limit=50', { token: user.token });
  assert.equal(sessions.sessions.length, 1);
  const record = sessions.sessions[0];
  assert.equal(record.id, session.id);
  assert.equal(record.status, 'finished');
  assert.equal(record.result, 'granted');
  assert.ok(record.distanceM > 650, `距离 ${record.distanceM} 应接近 700 m`);
  assert.ok(record.durationS >= 60);
  assert.ok(record.avgPaceSecPerKm > 0);
  assert.equal(record.avgSpeedKmh, null);
  assertAreaClose(record.netGainM2, finish.netGainM2, 0.001);

  const detail = await api.ok('GET', `/sessions/${session.id}`, { token: user.token });
  assert.equal(detail.points.length, points.length);
  assert.equal(detail.points[0].seq, 0);
  assert.ok(detail.points[0].t.length > 0);

  const map = await listTerritories(api, user.token, 'run', bboxString());
  const territory = map.territories[0];
  const detailTerritory = await api.ok('GET', `/territories/${territory.id}`, { token: user.token });
  assert.equal(detailTerritory.territory.owner.nickname, '周宁');
  assert.match(detailTerritory.territory.owner.shortCode, /^[A-Z0-9]{6}$/);
  assertAreaClose(detailTerritory.territory.areaM2, 30000, 0.03);
  assert.ok(Date.parse(detailTerritory.territory.acquiredAt) > 0);

  const board = await api.ok('GET', '/leaderboard?sport=run&scope=city&city=杭州', {
    token: user.token
  });
  assert.equal(board.city, '杭州');
  assert.equal(board.me.rank, 1);
  assertAreaClose(board.me.areaM2, 30000, 0.03);
  assert.equal(board.entries[0].user.id, user.user.id);

  const national = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: user.token
  });
  assert.equal(national.me.rank, 1);
});

test('EXP-JOURNEY-03 放弃领地：地图、统计、账本同时变化，记录不受影响', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '陈叔');
  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const { session } = await runSession(api, user.token, 'run', points);

  const before = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(before.territories.length, 1);
  const territoryId = before.territories[0].id;

  const abandoned = await api.raw('DELETE', `/territories/${territoryId}`, { token: user.token });
  assert.equal(abandoned.status, 204);

  const after = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(after.territories.length, 0);
  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.areaM2, 0);
  assert.equal(me.layers.run.territoryCount, 0);
  assert.ok(me.layers.run.lostTotalM2 > 0);

  const ledger = await api.ok('GET', '/ledger?sport=run', { token: user.token });
  const abandonEntry = ledger.entries.find((entry) => entry.event === 'abandon');
  assert.ok(abandonEntry, '账本应记录放弃');
  assertAreaClose(abandonEntry.areaM2, 30000, 0.03);

  // 记录还在：放弃领地不等于删除运动记录（PRD D7）。
  const detail = await api.ok('GET', `/sessions/${session.id}`, { token: user.token });
  assert.equal(detail.session.result, 'granted');
});
