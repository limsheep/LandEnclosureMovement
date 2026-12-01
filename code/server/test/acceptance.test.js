import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertAreaClose,
  bboxString,
  countEvents,
  devLogin,
  finishSession,
  getMe,
  listTerritories,
  loopPoints,
  polylineCoords,
  pointsFromCoords,
  repeatLoopPoints,
  runSession,
  startSession,
  startTestServer,
  uploadPoints
} from './helpers.js';
import { buildSegments, extractClosure } from '../src/closure.js';

test('验收 1：未回到阈值内结束，有记录，三层领地不变', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '未闭合者');

  // 走三条边后停在离起点 200 m 的左上角，不回到 30 m 阈值内。
  const coords = polylineCoords([[0, 0], [300, 0], [300, 200], [0, 200]], 10);
  const points = pointsFromCoords(coords, { closeLoop: false });
  const { finish } = await runSession(api, user.token, 'run', points);

  assert.equal(finish.result, 'open');
  assert.equal(finish.grantedAreaM2, 0);
  assert.equal(finish.geometry, null);
  assert.equal(finish.reason.includes('未闭合'), true);

  const sessions = await api.ok('GET', '/sessions', { token: user.token });
  assert.equal(sessions.sessions.length, 1);
  assert.equal(sessions.sessions[0].result, 'open');
  assert.ok(sessions.sessions[0].distanceM > 700);

  const detail = await api.ok('GET', `/sessions/${sessions.sessions[0].id}`, {
    token: user.token
  });
  assert.equal(detail.points.length, points.length);

  const me = await getMe(api, user.token);
  for (const sport of ['run', 'ride', 'walk']) {
    assert.equal(me.layers[sport].areaM2, 0);
    assert.equal(me.layers[sport].territoryCount, 0);
  }
  const territories = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(territories.territories.length, 0);
});

test('验收 2：跑步闭合 2,000 m² 以上，只增加跑步层', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '跑步者');

  const expected = 200 * 150;
  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const { finish } = await runSession(api, user.token, 'run', points);

  assert.equal(finish.result, 'granted');
  assertAreaClose(finish.grantedAreaM2, expected, 0.03, 'granted');
  assertAreaClose(finish.netGainM2, expected, 0.03, 'netGain');
  assert.equal(finish.geometry.type, 'MultiPolygon');
  assert.equal(finish.transferredWholeCount, 0);

  const me = await getMe(api, user.token);
  assertAreaClose(me.layers.run.areaM2, expected, 0.03, 'run');
  assert.equal(me.layers.run.territoryCount, 1);
  assert.equal(me.layers.ride.areaM2, 0);
  assert.equal(me.layers.walk.areaM2, 0);
  assert.equal(me.layers.run.closedCount, 1);
  assert.equal(me.city, '杭州');

  const territories = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(territories.territories.length, 1);
  assert.equal(territories.territories[0].owner.id, user.user.id);
});

test('验收 3：同一区域跑三圈，面积只算一块', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '绕圈者');

  const expected = 200 * 150;
  const points = repeatLoopPoints(3, { width: 200, height: 150, spacing: 10 });
  const { finish } = await runSession(api, user.token, 'run', points);

  assert.equal(finish.result, 'granted');
  assertAreaClose(finish.grantedAreaM2, expected, 0.03, '三圈 granted');
  assertAreaClose(finish.netGainM2, expected, 0.03, '三圈 netGain');

  const me = await getMe(api, user.token);
  assertAreaClose(me.layers.run.areaM2, expected, 0.03, '三圈 area');
  assert.equal(me.layers.run.territoryCount, 1);
  assert.ok(me.layers.run.areaM2 < expected * 1.5, '三圈不能乘 3');
});

test('验收 4：覆盖低于 95%，相交部分改归新用户，其余留给原主', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const alice = await devLogin(api, '原主人');
  const bob = await devLogin(api, '新主人');

  const alicePoints = loopPoints({ width: 300, height: 200, spacing: 10 });
  const aliceResult = await runSession(api, alice.token, 'run', alicePoints);
  assert.equal(aliceResult.finish.result, 'granted');
  assertAreaClose(aliceResult.finish.grantedAreaM2, 60000, 0.03, 'A 初始');

  // B 的环只盖住 A 的右边 100 m：相交 100 × 200 = 20,000 m²，占 A 的 1/3。
  const bobPoints = loopPoints({ x0: 200, width: 200, height: 200, spacing: 10 });
  const bobResult = await runSession(api, bob.token, 'run', bobPoints);
  assert.equal(bobResult.finish.result, 'granted');
  assertAreaClose(bobResult.finish.grantedAreaM2, 40000, 0.03, 'B granted');
  assertAreaClose(bobResult.finish.gainedFromOthersM2, 20000, 0.03, 'B 从他人获得');
  assert.equal(bobResult.finish.transferredWholeCount, 0);

  const meAlice = await getMe(api, alice.token);
  const meBob = await getMe(api, bob.token);
  assertAreaClose(meAlice.layers.run.areaM2, 40000, 0.03, 'A 剩余');
  assert.equal(meAlice.layers.run.territoryCount, 1);
  assertAreaClose(meBob.layers.run.areaM2, 40000, 0.03, 'B 当前');
  assertAreaClose(meAlice.layers.run.lostTotalM2, 20000, 0.03, 'A 累计失去');

  const territories = await listTerritories(api, alice.token, 'run', bboxString());
  assert.equal(territories.territories.length, 2);
  const aliceTerritory = territories.territories.find((item) => item.owner.id === alice.user.id);
  const bobTerritory = territories.territories.find((item) => item.owner.id === bob.user.id);
  assertAreaClose(aliceTerritory.areaM2, 40000, 0.03, 'A 领地');
  assertAreaClose(bobTerritory.areaM2, 40000, 0.03, 'B 领地');

  const notifications = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(notifications.unread, 1);
  const notice = notifications.notifications[0];
  assert.equal(notice.event, 'partial_lost');
  assert.equal(notice.counterPartyNickname, '新主人');
  assertAreaClose(notice.areaM2, 20000, 0.03, '通知失去');
  assert.equal(notice.bbox.length, 4);
  assert.ok(notice.territoryId);

  const aliceLedger = await api.ok('GET', '/ledger?sport=run', { token: alice.token });
  assert.equal(countEvents(aliceLedger.entries, 'partial_lost'), 1);
  const bobLedger = await api.ok('GET', '/ledger?sport=run', { token: bob.token });
  assert.equal(countEvents(bobLedger.entries, 'gain'), 1);

  // 通知标已读；不能放弃别人的领地。
  const read = await api.raw('POST', `/notifications/${notice.id}/read`, { token: alice.token });
  assert.equal(read.status, 204);
  const afterRead = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(afterRead.unread, 0);
  assert.equal(afterRead.notifications[0].read, true);

  const forbiddenAbandon = await api.raw('DELETE', `/territories/${bobTerritory.id}`, {
    token: alice.token
  });
  assert.equal(forbiddenAbandon.status, 403);
  assert.equal(forbiddenAbandon.body.error.code, 'FORBIDDEN');
});

test('额外：两个用户先后覆盖同一块，后提交基于新几何计算', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const alice = await devLogin(api, '先到阿甲');
  const bob = await devLogin(api, '中间阿乙');
  const carol = await devLogin(api, '后到阿丙');

  await runSession(api, alice.token, 'run', loopPoints({ width: 300, height: 200, spacing: 10 }));
  const bobResult = await runSession(
    api, bob.token, 'run',
    loopPoints({ width: 200, height: 200, spacing: 10 })
  );
  assert.equal(bobResult.finish.result, 'granted');
  assertAreaClose(bobResult.finish.gainedFromOthersM2, 40000, 0.03, 'B 第一轮');

  const carolResult = await runSession(
    api, carol.token, 'run',
    loopPoints({ width: 200, height: 200, spacing: 10 })
  );
  assert.equal(carolResult.finish.result, 'granted');
  assert.equal(carolResult.finish.transferredWholeCount, 1, 'C 基于 B 已更新的几何整块接管');
  assertAreaClose(carolResult.finish.gainedFromOthersM2, 40000, 0.03, 'C 从 B 获得');

  const meAlice = await getMe(api, alice.token);
  const meBob = await getMe(api, bob.token);
  const meCarol = await getMe(api, carol.token);
  assertAreaClose(meAlice.layers.run.areaM2, 20000, 0.03, 'A 剩余');
  assert.equal(meBob.layers.run.areaM2, 0);
  assertAreaClose(meCarol.layers.run.areaM2, 40000, 0.03, 'C 当前');
});

test('验收 5：覆盖 95% 及以上，整块划转', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const alice = await devLogin(api, '被夺者');
  const bob = await devLogin(api, '夺取者');

  const aliceResult = await runSession(
    api, alice.token, 'run', loopPoints({ width: 200, height: 200, spacing: 10 })
  );
  assert.equal(aliceResult.finish.result, 'granted');
  assertAreaClose(aliceResult.finish.grantedAreaM2, 40000, 0.03, 'A 初始');

  // 220 × 220，完全包住 A 的 200 × 200，相交比例 100%。
  const bobResult = await runSession(
    api, bob.token, 'run',
    loopPoints({ x0: -10, y0: -10, width: 220, height: 220, spacing: 10 })
  );
  assert.equal(bobResult.finish.result, 'granted');
  assert.equal(bobResult.finish.transferredWholeCount, 1);
  assertAreaClose(bobResult.finish.grantedAreaM2, 48400, 0.03, 'B G');
  assertAreaClose(bobResult.finish.gainedFromOthersM2, 40000, 0.03, 'B 从他人获得');
  assertAreaClose(bobResult.finish.netGainM2, 48400, 0.03, 'B 净增');

  const meAlice = await getMe(api, alice.token);
  const meBob = await getMe(api, bob.token);
  assert.equal(meAlice.layers.run.areaM2, 0);
  assert.equal(meAlice.layers.run.territoryCount, 0);
  assertAreaClose(meBob.layers.run.areaM2, 48400, 0.03, 'B 当前');

  const territories = await listTerritories(api, alice.token, 'run', bboxString());
  assert.equal(territories.territories.length, 1);
  assert.equal(territories.territories[0].owner.id, bob.user.id);

  const notifications = await api.ok('GET', '/notifications', { token: alice.token });
  assert.equal(notifications.notifications.length, 1);
  assert.equal(notifications.notifications[0].event, 'whole_lost');
  assertAreaClose(notifications.notifications[0].areaM2, 40000, 0.03, '整块通知');
  assert.equal(notifications.notifications[0].counterPartyNickname, '夺取者');

  const ledger = await api.ok('GET', '/ledger?sport=run', { token: alice.token });
  assert.equal(countEvents(ledger.entries, 'whole_lost'), 1);
});

test('验收 6：自己的领地相距 3 m 内合并成一块，面积不重复', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '合并者');

  const first = await runSession(
    api, user.token, 'run', loopPoints({ width: 160, height: 160, spacing: 10 })
  );
  assert.equal(first.finish.result, 'granted');
  const firstArea = first.finish.grantedAreaM2;

  // 第二块与第一块边界相距 2 m（< 3 m），应当合并为一条领地记录。
  const second = await runSession(
    api, user.token, 'run',
    loopPoints({ x0: 162, width: 160, height: 160, spacing: 10 })
  );
  assert.equal(second.finish.result, 'granted');

  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.territoryCount, 1);
  assertAreaClose(me.layers.run.areaM2, firstArea + second.finish.grantedAreaM2, 0.03, '合并面积');
  assert.ok(me.layers.run.areaM2 < (firstArea + second.finish.grantedAreaM2) * 1.03);

  const territories = await listTerritories(api, user.token, 'run', bboxString({ maxX: 1000 }));
  assert.equal(territories.territories.length, 1);
  // 补了 3 m 合并缝，合并后几何连通为单个 Polygon。
  assert.equal(territories.territories[0].geometry.coordinates.length, 1);

  const ledger = await api.ok('GET', '/ledger?sport=run', { token: user.token });
  assert.ok(countEvents(ledger.entries, 'merge') >= 1);
});

test('验收 7：步行用骑行速度，不发放、记录保留', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '快走者');

  // 6 m/s = 21.6 km/h，远高于步行速度带 2–8 km/h。
  const points = loopPoints(
    { width: 200, height: 200, spacing: 10 },
    { speed: 6 }
  );
  const { finish } = await runSession(api, user.token, 'walk', points);

  assert.equal(finish.result, 'speed');
  assert.equal(finish.geometry, null);
  assert.equal(finish.reason.includes('步行'), true);

  const sessions = await api.ok('GET', '/sessions', { token: user.token });
  assert.equal(sessions.sessions.length, 1);
  assert.equal(sessions.sessions[0].distanceM > 700, true);
  const detail = await api.ok('GET', `/sessions/${sessions.sessions[0].id}`, {
    token: user.token
  });
  assert.equal(detail.points.length, points.length);

  const me = await getMe(api, user.token);
  assert.equal(me.layers.walk.areaM2, 0);
  assert.equal(me.layers.walk.sessionCount, 1);
});

test('验收 8：跑步单次面积超过 2 km²，不发放领地', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '大圈者');

  // 1700 × 1600 = 2.72 km²，超过跑步 2 km² 上限。
  const points = loopPoints({ width: 1700, height: 1600, spacing: 10 });
  const { finish } = await runSession(api, user.token, 'run', points);

  assert.equal(finish.result, 'too_big');
  assert.equal(finish.geometry, null);
  assert.equal(finish.reason.includes('上限'), true);

  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.areaM2, 0);
  assert.equal(me.layers.run.sessionCount, 1);
  const sessions = await api.ok('GET', '/sessions', { token: user.token });
  assert.equal(sessions.sessions.length, 1);
});

test('finish 判定顺序：时长不足优先于闭合，未闭合优先于速度', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const shortUser = await devLogin(api, '短时跑者');
  const speedUser = await devLogin(api, '慢走者');

  // 几何上完全闭合，但轨迹只跨 7 秒，应先判 too_short。
  const tooShortPoints = loopPoints(
    { width: 200, height: 150, spacing: 10 },
    { dtMs: 100 }
  );
  const tooShort = await runSession(api, shortUser.token, 'run', tooShortPoints);
  assert.equal(tooShort.finish.result, 'too_short');
  assert.equal(tooShort.finish.geometry, null);

  // 未闭合 + 步行速度明显超带：应先判 open，不进入速度分支。
  const openCoords = polylineCoords([[0, 0], [300, 0], [300, 200], [0, 200]], 10);
  const openPoints = pointsFromCoords(openCoords, { speed: 6, closeLoop: false });
  const open = await runSession(api, speedUser.token, 'walk', openPoints);
  assert.equal(open.finish.result, 'open');
  assert.equal(open.finish.geometry, null);
});

test('面积不足：周长达到下限但 G 小于最小面积，返回 too_small', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '小圈者');

  // 220 × 9 ≈ 1,980 m²，周长约 458 m ≥ 400 m，但小于跑步 2,000 m² 下限。
  const points = loopPoints(
    { width: 220, height: 9, spacing: 5 },
    { speed: 3 }
  );
  const { finish } = await runSession(api, user.token, 'run', points);
  assert.equal(finish.result, 'too_small');
  assert.equal(finish.geometry, null);
  assert.equal(finish.reason.includes('最小面积'), true);

  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.areaM2, 0);
  const sessions = await api.ok('GET', '/sessions', { token: user.token });
  assert.equal(sessions.sessions.length, 1);
});

test('验收 9：暂停超过 45 秒，缺口不成边', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '暂停者');

  const startMs = Date.now() - 600000;
  const first = polylineCoords([[0, 0], [300, 0], [300, 200], [0, 200]], 10);
  const segment1 = pointsFromCoords(first, { startMs, closeLoop: false });
  // 暂停 61 秒后从左上角沿左边回到起点。若跨段连线，会围成一个 300 × 200 的矩形。
  const second = polylineCoords([[0, 200], [0, 0]], 10);
  const segment2 = pointsFromCoords(second, {
    startMs: startMs + 140000,
    startSeq: segment1.length,
    closeLoop: false
  });
  const points = segment1.concat(segment2);

  const normalized = points.map((point) => ({ ...point, tMs: Date.parse(point.t) }));
  const segments = buildSegments(normalized, 'run');
  assert.equal(segments.length, 2, '暂停缺口必须切成两段');
  const closure = extractClosure(normalized, 'run');
  assert.equal(closure.geometry.coordinates.length, 0, '跨缺口不能围成 G');
  assert.equal(closure.rings.length, 0);

  const session = await startSession(api, user.token, 'run');
  await uploadPoints(api, user.token, session.id, points);
  const finish = await finishSession(api, user.token, session.id, points);
  assert.equal(finish.result, 'open');
  assert.equal(finish.geometry, null);
  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.areaM2, 0);
});

test('验收 10：同一会话重复 finish 只发放一次', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '补传者');

  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const { session } = await runSession(api, user.token, 'run', points);

  const second = await finishSession(api, user.token, session.id, points);
  const me = await getMe(api, user.token);
  assert.equal(me.layers.run.territoryCount, 1);
  assertAreaClose(me.layers.run.areaM2, 30000, 0.03, '重复 finish 后面积');

  const ledger = await api.ok('GET', '/ledger?sport=run', { token: user.token });
  assert.equal(countEvents(ledger.entries, 'gain'), 1);

  // 再提交一次（模拟断网重传）仍未新增。
  const third = await finishSession(api, user.token, session.id, points);
  assert.equal(third.result, second.result);
  assert.equal(third.grantedAreaM2, second.grantedAreaM2);
  assert.equal(third.netGainM2, second.netGainM2);
  assert.deepEqual(third.geometry, second.geometry);

  const meAgain = await getMe(api, user.token);
  assert.equal(meAgain.layers.run.areaM2, me.layers.run.areaM2);
  assert.equal(meAgain.layers.run.territoryCount, 1);
});

test('验收 11：删除运动记录，地图上的领地不变', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const user = await devLogin(api, '删记录者');

  const points = loopPoints({ width: 200, height: 150, spacing: 10 });
  const { session } = await runSession(api, user.token, 'run', points);
  const beforeMe = await getMe(api, user.token);
  const beforeTerritories = await listTerritories(api, user.token, 'run', bboxString());

  const deleted = await api.raw('DELETE', `/sessions/${session.id}`, { token: user.token });
  assert.equal(deleted.status, 204);
  assert.equal((await api.raw('GET', `/sessions/${session.id}`, { token: user.token })).status, 404);
  const sessions = await api.ok('GET', '/sessions', { token: user.token });
  assert.equal(sessions.sessions.length, 0);

  const afterMe = await getMe(api, user.token);
  const afterTerritories = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(afterMe.layers.run.areaM2, beforeMe.layers.run.areaM2);
  assert.equal(afterMe.layers.run.territoryCount, 1);
  assert.equal(afterTerritories.territories.length, beforeTerritories.territories.length);
  assert.equal(afterTerritories.territories[0].id, beforeTerritories.territories[0].id);
});

test('验收 12：放弃领地后区域无主，原主不自动拿回', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const alice = await devLogin(api, '原主甲');
  const bob = await devLogin(api, '现主乙');

  await runSession(api, alice.token, 'run', loopPoints({ width: 200, height: 200, spacing: 10 }));
  const whole = await runSession(
    api, bob.token, 'run',
    loopPoints({ x0: -10, y0: -10, width: 220, height: 220, spacing: 10 })
  );
  assert.equal(whole.finish.transferredWholeCount, 1);

  const bobView = await listTerritories(api, bob.token, 'run', bboxString());
  const bobTerritory = bobView.territories.find((item) => item.owner.id === bob.user.id);
  assert.ok(bobTerritory);

  const abandoned = await api.raw('DELETE', `/territories/${bobTerritory.id}`, {
    token: bob.token
  });
  assert.equal(abandoned.status, 204);

  const afterBob = await getMe(api, bob.token);
  const afterAlice = await getMe(api, alice.token);
  assert.equal(afterBob.layers.run.areaM2, 0);
  assert.equal(afterAlice.layers.run.areaM2, 0, '不能自动退回上一任');
  assert.equal(afterAlice.layers.run.territoryCount, 0);

  const territories = await listTerritories(api, alice.token, 'run', bboxString());
  assert.equal(territories.territories.length, 0);

  const ledger = await api.ok('GET', '/ledger?sport=run', { token: bob.token });
  const abandonEntries = ledger.entries.filter((entry) => entry.event === 'abandon');
  assert.equal(abandonEntries.length, 1);
  assertAreaClose(abandonEntries[0].areaM2, 48400, 0.03, '放弃面积');
});
