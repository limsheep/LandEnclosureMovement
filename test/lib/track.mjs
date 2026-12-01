/**
 * 轨迹与断言的测试工具。
 *
 * 几何点列的构造复用服务端测试工具（同一套米制坐标、同一条杭州基线），
 * 但体验用例只通过 HTTP 驱动，不直接调用结算函数。
 */

import assert from 'node:assert/strict';
import {
  M_PER_DEG_LAT,
  M_PER_DEG_LNG,
  ORIGIN,
  areaOf,
  bboxString,
  getMe,
  listTerritories,
  loopPoints,
  pointsFromCoords,
  polylineCoords,
  rectGeometry,
  rectRingCoords,
  repeatLoopPoints,
  toLngLat
} from '../../code/server/test/helpers.js';

export {
  M_PER_DEG_LAT,
  M_PER_DEG_LNG,
  ORIGIN,
  areaOf,
  bboxString,
  getMe,
  listTerritories,
  loopPoints,
  pointsFromCoords,
  polylineCoords,
  rectGeometry,
  rectRingCoords,
  repeatLoopPoints,
  toLngLat
};

/** 统计账本里某种事件的条数。 */
export function countEvents(entries, event) {
  return entries.filter((entry) => entry.event === event).length;
}

/** 开始一场运动。 */
export async function startSession(api, token, sport) {
  const { session } = await api.ok('POST', '/sessions', { token, body: { sport } });
  return session;
}

/** 按客户端习惯每 20 个点批量追加。 */
export async function uploadPoints(api, token, sessionId, points, batchSize = 20) {
  let accepted = 0;
  for (let index = 0; index < points.length; index += batchSize) {
    const batch = points.slice(index, index + batchSize);
    const result = await api.ok('POST', `/sessions/${sessionId}/points`, {
      token,
      body: { startSeq: batch[0].seq, points: batch }
    });
    accepted += result.accepted;
  }
  return accepted;
}

/** 结束并结算。points 省略时模型“点已经全部上传”。 */
export async function finishSession(api, token, sessionId, points = null) {
  const body = { endedAt: points === null ? new Date().toISOString() : points[points.length - 1].t };
  if (points !== null) {
    body.points = points;
  }
  return api.ok('POST', `/sessions/${sessionId}/finish`, { token, body });
}

/** 开始 → 上传 → 结束。 */
export async function runSession(api, token, sport, points) {
  const session = await startSession(api, token, sport);
  await uploadPoints(api, token, session.id, points);
  const finish = await finishSession(api, token, session.id, points);
  return { session, finish };
}

/** 直接写入一块领地（用于构造榜单/截断等数据规模场景，绕过耗时结算）。 */
export function seedTerritory(store, user, sport, options = {}) {
  const geometry = rectGeometry(options);
  return store.addTerritory({
    userId: user.id,
    sport,
    geometry,
    areaM2: areaOf(geometry),
    acquiredAt: options.acquiredAt,
    updatedAt: options.updatedAt
  });
}

/** 直接建一个账号（不走 HTTP），返回 { id, nickname, shortCode }。 */
export function seedUser(store, nickname) {
  return store.createUser({
    openId: `seed:${nickname}:${Math.random().toString(36).slice(2)}`,
    nickname
  });
}

/** 断言面积在相对误差内。 */
export function assertAreaClose(actual, expected, tolerance = 0.03, message = '') {
  assert.ok(Number.isFinite(actual), `${message} 面积不是数字：${actual}`);
  const delta = Math.abs(actual - expected);
  assert.ok(
    delta <= Math.abs(expected) * tolerance,
    `${message} 面积 ${actual} 与期望 ${expected} 相差 ${delta}，超过 ${tolerance * 100}%`
  );
}

/** 断言错误响应结构固定为 { error: { code, message } }。 */
export function assertErrorBody(result, status, code) {
  assert.equal(result.status, status);
  assert.equal(typeof result.body, 'object');
  assert.equal(result.body.error.code, code);
  assert.equal(typeof result.body.error.message, 'string');
  assert.ok(result.body.error.message.length > 0, '错误文案不能为空');
}
