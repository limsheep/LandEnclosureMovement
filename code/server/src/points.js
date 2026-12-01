/**
 * 轨迹点批量追加与校验。
 *
 * 幂等键是“会话 id + 起始序号”：客户端断网重传同一批点时，已经存在的序号
 * 会被跳过；序号跳变、时间倒序、纬度越界返回 LOCATION_INVALID。
 */

import { TRACK_POLICY } from './config.js';
import { ApiError, badRequest } from './errors.js';

function requireFiniteNumber(value, field) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw badRequest(`${field} 必须是数字`);
  }
  return number;
}

export function normalizePoint(raw, expectedSeq) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw badRequest('轨迹点必须是对象');
  }
  const seq = Number(raw.seq);
  if (!Number.isInteger(seq) || seq < 0) {
    throw badRequest('seq 必须是非负整数', 'LOCATION_INVALID');
  }
  if (seq !== expectedSeq) {
    throw badRequest(`seq 不连续：期望 ${expectedSeq}，收到 ${seq}`, 'LOCATION_INVALID');
  }
  const lat = requireFiniteNumber(raw.lat, 'lat');
  const lng = requireFiniteNumber(raw.lng, 'lng');
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw badRequest('经纬度越界', 'LOCATION_INVALID');
  }
  const accuracy = requireFiniteNumber(raw.accuracy, 'accuracy');
  if (accuracy < 0 || accuracy > 100000) {
    throw badRequest('accuracy 越界', 'LOCATION_INVALID');
  }
  const speed = requireFiniteNumber(raw.speed, 'speed');
  if (speed < 0 || speed > 1000) {
    throw badRequest('speed 越界', 'LOCATION_INVALID');
  }
  let altitude = null;
  if (raw.altitude !== null && raw.altitude !== undefined) {
    altitude = requireFiniteNumber(raw.altitude, 'altitude');
  }
  if (typeof raw.t !== 'string' || raw.t.length === 0) {
    throw badRequest('t 必须是 ISO 8601 字符串', 'LOCATION_INVALID');
  }
  const tMs = Date.parse(raw.t);
  if (!Number.isFinite(tMs)) {
    throw badRequest('t 不是合法时间', 'LOCATION_INVALID');
  }
  return {
    seq,
    lat,
    lng,
    altitude,
    accuracy,
    speed,
    t: new Date(tMs).toISOString(),
    tMs
  };
}

function samePoint(a, b) {
  return a.seq === b.seq &&
    a.lat === b.lat &&
    a.lng === b.lng &&
    a.accuracy === b.accuracy &&
    a.speed === b.speed &&
    a.t === b.t &&
    a.altitude === b.altitude;
}

/**
 * 把一批点追加到 session.points。
 * @returns {{accepted: number, nextSeq: number}}
 */
export function appendPointBatch(session, { startSeq, points }) {
  const start = Number(startSeq);
  if (!Number.isInteger(start) || start < 0) {
    throw badRequest('startSeq 必须是非负整数');
  }
  if (!Array.isArray(points)) {
    throw badRequest('points 必须是数组');
  }
  if (points.length > TRACK_POLICY.MAX_POINTS) {
    throw badRequest('单批点数超过上限', 'INVALID_ARGUMENT');
  }

  const existing = session.points;
  let accepted = 0;
  for (let index = 0; index < points.length; index++) {
    const seq = start + index;
    const point = normalizePoint(points[index], seq);

    if (seq < existing.length) {
      if (!samePoint(existing[seq], point)) {
        throw new ApiError(
          400,
          'LOCATION_INVALID',
          `重复序号 ${seq} 的内容与已保存点不一致`
        );
      }
      continue;
    }
    if (seq > existing.length) {
      throw new ApiError(
        400,
        'LOCATION_INVALID',
        `序号跳变：期望 ${existing.length}，收到 ${seq}`
      );
    }
    if (existing.length >= TRACK_POLICY.MAX_POINTS) {
      throw new ApiError(400, 'INVALID_ARGUMENT', '单次运动点数已达上限 20000');
    }
    const previous = existing.length > 0 ? existing[existing.length - 1] : null;
    if (previous !== null && point.tMs < previous.tMs) {
      throw new ApiError(400, 'LOCATION_INVALID', '轨迹点时间倒序');
    }
    existing.push(point);
    accepted++;
  }

  return { accepted, nextSeq: existing.length };
}
