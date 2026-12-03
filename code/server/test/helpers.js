/**
 * 测试辅助：启动真实 HTTP 服务、合成杭州附近的矩形轨迹、断言面积。
 * 所有数据都是本地合成点列，不访问外部网络。
 */

import http from 'node:http';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';
import { createApp } from '../src/api.js';
import { geometryAreaM2, closeRing } from '../src/geo.js';

export const ORIGIN = { lng: 120.15, lat: 30.28 };
export const M_PER_DEG_LAT = 111320;
export const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos(ORIGIN.lat * Math.PI / 180);

export function toLngLat(xM, yM) {
  return [
    ORIGIN.lng + xM / M_PER_DEG_LNG,
    ORIGIN.lat + yM / M_PER_DEG_LAT
  ];
}

export async function startTestServer({ filePath = null, avatarDir = null, huaweiAuth = null,
  adminToken = '' } = {}) {
  const store = createStore({ filePath, avatarDir });
  const options = { store, allowDevAuth: true, adminToken };
  if (huaweiAuth !== null) {
    options.huaweiAuth = huaweiAuth;
  }
  const app = createApp(options);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/v1`;

  const api = {
    base,
    async raw(method, path, { token, body, headers = {} } = {}) {
      const requestHeaders = { ...headers };
      if (token) {
        requestHeaders.authorization = `Bearer ${token}`;
      }
      if (body !== undefined) {
        requestHeaders['content-type'] = 'application/json';
      }
      const response = await fetch(base + path, {
        method,
        headers: requestHeaders,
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
    },
    async ok(method, path, options = {}) {
      const result = await api.raw(method, path, options);
      if (result.status < 200 || result.status >= 300) {
        throw new Error(`${method} ${path} -> ${result.status} ${JSON.stringify(result.body)}`);
      }
      return result.body;
    }
  };

  return {
    server,
    store,
    api,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      server.closeAllConnections?.();
    }
  };
}

export async function devLogin(api, nickname) {
  return api.ok('POST', '/auth/dev', { body: { nickname } });
}

/** 矩形边框坐标（米，相对杭州原点），不含重复的闭合点。 */
export function rectRingCoords({
  x0 = 0,
  y0 = 0,
  width = 200,
  height = 150,
  spacing = 10
} = {}) {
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
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.round(length / spacing));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  return out;
}

/** 折线坐标，不含重复点。 */
export function polylineCoords(vertices, spacing = 10) {
  const out = [];
  for (let i = 1; i < vertices.length; i++) {
    const [ax, ay] = vertices[i - 1];
    const [bx, by] = vertices[i];
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.round(length / spacing));
    const start = i === 1 ? 0 : 1;
    for (let step = start; step <= steps; step++) {
      const t = step / steps;
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  return out;
}

/**
 * 把米制坐标转成 API GeoPoint。
 * @param {number[][]} coords 米制坐标
 * @param {object} options
 * @param {boolean} options.closeLoop 是否在末尾补回起点（同一坐标、下一时刻）
 */
export function pointsFromCoords(coords, {
  startSeq = 0,
  startMs = Date.now() - 600000,
  dtMs = 1000,
  speed = 3,
  accuracy = 5,
  closeLoop = true
} = {}) {
  const list = closeLoop ? coords.concat([coords[0]]) : coords;
  return list.map(([x, y], index) => {
    const [lng, lat] = toLngLat(x, y);
    return {
      seq: startSeq + index,
      lat,
      lng,
      altitude: null,
      accuracy,
      speed,
      t: new Date(startMs + index * dtMs).toISOString()
    };
  });
}

export function loopPoints(options = {}, pointOptions = {}) {
  return pointsFromCoords(rectRingCoords(options), pointOptions);
}

export function repeatLoopPoints(laps, options = {}, pointOptions = {}) {
  const ring = rectRingCoords(options);
  const coords = [];
  for (let lap = 0; lap < laps; lap++) {
    coords.push(...ring);
  }
  return pointsFromCoords(coords, { ...pointOptions, closeLoop: true });
}

export async function startSession(api, token, sport) {
  const { session } = await api.ok('POST', '/sessions', { token, body: { sport } });
  return session;
}

export async function uploadPoints(api, token, sessionId, points) {
  return api.ok('POST', `/sessions/${sessionId}/points`, {
    token,
    body: { startSeq: points[0]?.seq ?? 0, points }
  });
}

export async function finishSession(api, token, sessionId, points) {
  return api.ok('POST', `/sessions/${sessionId}/finish`, {
    token,
    body: { endedAt: points[points.length - 1].t }
  });
}

/** 开始、上传、结束一条龙。 */
export async function runSession(api, token, sport, points) {
  const session = await startSession(api, token, sport);
  const upload = await uploadPoints(api, token, session.id, points);
  const finish = await finishSession(api, token, session.id, points);
  return { session, upload, finish };
}

export async function getMe(api, token) {
  return api.ok('GET', '/me', { token });
}

export async function listTerritories(api, token, sport, bbox, zoom = 15) {
  const query = new URLSearchParams({ sport, bbox, zoom: String(zoom) });
  return api.ok('GET', `/territories?${query.toString()}`, { token });
}

export function bboxString({
  minX = -1000,
  minY = -1000,
  maxX = 5000,
  maxY = 5000
} = {}) {
  const [minLng, minLat] = toLngLat(minX, minY);
  const [maxLng, maxLat] = toLngLat(maxX, maxY);
  return [minLng, minLat, maxLng, maxLat].join(',');
}

export function rectGeometry({
  x0 = 0,
  y0 = 0,
  width = 200,
  height = 150
} = {}) {
  const corners = [
    [x0, y0],
    [x0 + width, y0],
    [x0 + width, y0 + height],
    [x0, y0 + height]
  ].map(([x, y]) => toLngLat(x, y));
  return {
    type: 'MultiPolygon',
    coordinates: [[closeRing(corners)]]
  };
}

export function areaOf(geometry) {
  return geometryAreaM2(geometry);
}

export function assertAreaClose(actual, expected, tolerance = 0.03, message = '') {
  assert.ok(Number.isFinite(actual), `${message} 面积不是数字`);
  const delta = Math.abs(actual - expected);
  assert.ok(
    delta <= Math.abs(expected) * tolerance,
    `${message} 面积 ${actual} 与期望 ${expected} 相差 ${delta}，超过 ${tolerance * 100}%`
  );
}

export function countEvents(entries, event) {
  return entries.filter((entry) => entry.event === event).length;
}
