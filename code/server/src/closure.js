/**
 * PRD 7.3：从一次运动的连续段中找出闭合区域 G。
 *
 * 处理顺序：
 *  1. 丢弃精度差于 40 m 的点，抽稀 4 m；
 *  2. 时间间隔 > 45 s 或相邻保留点距离 > 80 m 切段，段与段永不拼接；
 *  3. 同一段内，新点与较早点的距离 < 闭合阈值，且两点之间路径长度达到
 *     成环最短路径（0.8 × 最短周长，且 ≥ 200 m），取满足条件的最早点；
 *  4. 收口边长度小于闭合阈值；
 *  5. 候选环自交时拆成简单多边形，分别校验周长与面积；
 *  6. 所有合格环做并集，往返尾巴不进入 G。
 */

import {
  cleanRing,
  closeRing,
  geometryAreaM2,
  haversine,
  isSimpleRing,
  ringAreaM2,
  ringPerimeterM,
  segmentIntersection,
  simplifyGeometry,
  simplifyRing,
  unionGeometries,
  emptyMultiPolygon
} from './geo.js';
import { SPORT_CONFIG, TRACK_POLICY, sportConfig } from './config.js';
import { ApiError } from './errors.js';

const SPLIT_MAX_DEPTH = 64;

export function pointTimeMs(point) {
  if (Number.isFinite(point.tMs)) {
    return point.tMs;
  }
  const parsed = Date.parse(point.t);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * 清洗点列并切段。输入按 seq 升序。
 * 返回 [{ points, startSeq, endSeq }]，每个 points 已抽稀。
 * 段与段之间不共享点。
 */
export function buildSegments(points, sport) {
  const cfg = sportConfig(sport);
  const segments = [];
  let current = null;
  let previousRaw = null;
  let previousKept = null;

  for (const raw of points) {
    const accuracy = Number(raw.accuracy);
    if (!Number.isFinite(accuracy) || accuracy > TRACK_POLICY.MAX_ACCURACY_M || accuracy < 0) {
      continue;
    }
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue;
    }
    const point = {
      ...raw,
      lat,
      lng,
      tMs: pointTimeMs(raw)
    };

    if (current === null) {
      current = [point];
      previousRaw = point;
      previousKept = point;
      continue;
    }

    const dt = point.tMs - previousRaw.tMs;
    const distance = haversine(previousKept.lat, previousKept.lng, point.lat, point.lng);

    // GPS 漂移：十几秒内跳到几十米外，是定位尖刺，不是真的换段。
    // 尖刺若被当作切段，会把本已闭合的轨迹拆成两段，结算误判为未闭合。
    if (dt >= 0 && dt < 15_000 && distance / Math.max(1, dt / 1000) > 45) {
      previousRaw = point;
      continue;
    }

    if (dt > TRACK_POLICY.GAP_TIME_MS || distance > TRACK_POLICY.GAP_DISTANCE_M) {
      segments.push(current);
      current = [point];
      previousRaw = point;
      previousKept = point;
      continue;
    }

    previousRaw = point;
    if (distance < TRACK_POLICY.THINNING_M) {
      continue;
    }
    current.push(point);
    previousKept = point;
  }

  if (current !== null && current.length > 0) {
    segments.push(current);
  }

  return segments.map((segment) => ({
    points: segment,
    startSeq: segment[0].seq,
    endSeq: segment[segment.length - 1].seq
  }));
}

function cellKey(lng, lat, cellDeg) {
  return `${Math.floor(lng / cellDeg)}:${Math.floor(lat / cellDeg)}`;
}

/**
 * 找出一个连续段内所有“收口事件”的候选环。
 * 每个当前点只取满足条件的最早匹配点，让环尽量完整。
 */
export function findSegmentLoops(segment, sport, deadlineMs = null) {
  const cfg = sportConfig(sport);
  const points = segment.points;
  if (points.length < 4) {
    return [];
  }
  const prefix = [0];
  for (let i = 1; i < points.length; i++) {
    prefix.push(prefix[i - 1] + haversine(
      points[i - 1].lat, points[i - 1].lng,
      points[i].lat, points[i].lng
    ));
  }

  // 0.001° 在 30°N 约为 96 m × 111 m，阈值最大 40 m，查 3×3 足够。
  const cellDeg = 0.001;
  const cells = new Map();
  const loops = [];

  for (let j = 0; j < points.length; j++) {
    if (deadlineMs !== null && j % 256 === 0 && Date.now() > deadlineMs) {
      throw new ApiError(504, 'SETTLE_TIMEOUT', '结算超时，记录已保留，请重试');
    }
    const current = points[j];
    if (prefix[j] >= cfg.minLoopPathM) {
      const cx = Math.floor(current.lng / cellDeg);
      const cy = Math.floor(current.lat / cellDeg);
      let earliest = -1;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = cells.get(`${cx + dx}:${cy + dy}`);
          if (!bucket) {
            continue;
          }
          for (const i of bucket) {
            if (i >= j) {
              continue;
            }
            const pathLength = prefix[j] - prefix[i];
            if (pathLength < cfg.minLoopPathM) {
              continue;
            }
            const gap = haversine(points[i].lat, points[i].lng, current.lat, current.lng);
            if (gap >= cfg.closeThresholdM) {
              continue;
            }
            if (earliest === -1 || i < earliest) {
              earliest = i;
            }
          }
        }
      }
      if (earliest !== -1 && loops.length < TRACK_POLICY.MAX_CLOSURE_CANDIDATES) {
        const ring = [];
        for (let i = earliest; i <= j; i++) {
          ring.push([points[i].lng, points[i].lat]);
        }
        loops.push({
          startIndex: earliest,
          endIndex: j,
          startSeq: points[earliest].seq,
          endSeq: current.seq,
          ring,
          pathLengthM: prefix[j] - prefix[earliest],
          gapM: haversine(
            points[earliest].lat, points[earliest].lng,
            current.lat, current.lng
          )
        });
      }
    }

    const key = cellKey(current.lng, current.lat, cellDeg);
    const bucket = cells.get(key);
    if (bucket) {
      bucket.push(j);
    } else {
      cells.set(key, [j]);
    }
  }
  return loops.slice(0, TRACK_POLICY.MAX_CLOSURE_CANDIDATES);
}

function sameVertex(a, b) {
  return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
}

/**
 * 把自交环拆成简单环。
 * 先按重复顶点切（同一条轨迹绕多圈时会回到完全相同的坐标），
 * 再按非相邻边的真交点切。拆不动且仍自交时丢弃，避免把错误面积带进 G。
 */
export function splitSelfIntersectingRing(ring, depth = 0) {
  const open = cleanRing(ring);
  if (open.length < 3) {
    return [];
  }
  if (depth > SPLIT_MAX_DEPTH) {
    return isSimpleRing(open) ? [open] : [];
  }

  const n = open.length;
  // 1) 重复顶点：环在同一个点回到自己，切成两个子环。
  for (let i = 0; i < n; i++) {
    for (let k = i + 1; k < n; k++) {
      if (k - i < 3 || !sameVertex(open[i], open[k])) {
        continue;
      }
      const a = open.slice(i, k);
      const b = open.slice(k).concat(open.slice(0, i));
      if (a.length >= 3 && b.length >= 3) {
        return [
          ...splitSelfIntersectingRing(a, depth + 1),
          ...splitSelfIntersectingRing(b, depth + 1)
        ];
      }
    }
  }

  // 2) 非相邻边的真交点。
  for (let i = 0; i < n; i++) {
    const a1 = open[i];
    const a2 = open[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (j === i || j === (i + 1) % n || (j + 1) % n === i) {
        continue;
      }
      const b1 = open[j];
      const b2 = open[(j + 1) % n];
      const hit = segmentIntersection(a1, a2, b1, b2);
      if (!hit || !hit.proper) {
        continue;
      }
      const split = [hit.x, hit.y];
      const left = [split, ...open.slice(i + 1, j + 1)];
      const right = [split, ...open.slice(j + 1), ...open.slice(0, i + 1)];
      if (left.length >= 3 && right.length >= 3) {
        return [
          ...splitSelfIntersectingRing(left, depth + 1),
          ...splitSelfIntersectingRing(right, depth + 1)
        ];
      }
    }
  }

  if (isSimpleRing(open)) {
    return [open];
  }
  return [];
}

function ringKey(ring) {
  return ring.map((p) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`).join(';');
}

/**
 * 主入口：返回本次运动通过校验的闭合区域 G（MultiPolygon）。
 *
 * @returns {{geometry: object, areaM2: number, segments: object[], rings: number[][][]}}
 */
export function extractClosure(points, sport, deadlineMs = null) {
  const segments = buildSegments(points, sport);
  const rings = [];
  const seen = new Set();
  let candidateCount = 0;

  for (const segment of segments) {
    if (deadlineMs !== null && Date.now() > deadlineMs) {
      throw new ApiError(504, 'SETTLE_TIMEOUT', '结算超时，记录已保留，请重试');
    }
    const loops = findSegmentLoops(segment, sport, deadlineMs);
    candidateCount += loops.length;
    for (const loop of loops) {
      if (deadlineMs !== null && Date.now() > deadlineMs) {
        throw new ApiError(504, 'SETTLE_TIMEOUT', '结算超时，记录已保留，请重试');
      }
      // 先按 6 m 容差简化，再看自交：GPS 抖动造成的细小自交会被抹平，
      // 否则一个正常的 250 m 小圈会被拆成七八个碎片，每个都过不了周长/面积门槛。
      const simplifiedRing = simplifyRing(cleanRing(loop.ring), TRACK_POLICY.CLOSURE_SIMPLIFY_M);
      const simpleRings = splitSelfIntersectingRing(simplifiedRing);
      for (const simple of simpleRings) {
        const ring = cleanRing(simple);
        if (ring.length < 3 || !isSimpleRing(ring)) {
          continue;
        }
        const area = ringAreaM2(ring);
        const perimeter = ringPerimeterM(ring);
        // 碎片只挡针尖噪声；面积下限/上限在 7.4 对 G 统一判断：
        // 否则小圈会变成 open（拿不到 too_small），大圈会变成 open（拿不到 too_big）。
        if (area <= 0 || perimeter < TRACK_POLICY.MIN_RING_PERIMETER_M) {
          continue;
        }
        const key = ringKey(ring);
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        rings.push(ring);
      }
    }
  }

  if (rings.length === 0) {
    return {
      geometry: emptyMultiPolygon(),
      areaM2: 0,
      segments,
      rings,
      candidateCount
    };
  }

  const union = unionGeometries(rings.map((ring) => ({ type: 'MultiPolygon', coordinates: [[closeRing(ring)]] })));
  const simplified = simplifyGeometry(union, TRACK_POLICY.SIMPLIFY_TOLERANCE_M);
  const geometry = geometryAreaM2(simplified) > 0 ? simplified : union;
  return {
    geometry,
    areaM2: geometryAreaM2(geometry),
    segments,
    rings,
    candidateCount
  };
}

/**
 * 结算用的点列统计。距离按连续段分别累加，暂停/丢星造成的缺口不计距离，
 * 也不连成边。时长以轨迹段内时间跨度求和，缺口（> 45 s）不计入。
 */
export function computeTrackStats(points, {
  startedAt,
  endedAt,
  pausedTotalMs = 0,
  pauseIntervals = []
} = {}) {
  const segments = buildSegments(points, 'run'); // 切段规则与运动层无关，仅借用常量
  const pauses = pauseIntervals
    .map((interval) => ({
      startMs: Number(interval.startMs),
      endMs: Number(interval.endMs)
    }))
    .filter((interval) => Number.isFinite(interval.startMs) && Number.isFinite(interval.endMs));
  let distanceM = 0;
  let durationS = 0;
  let movingDurationS = 0;

  for (const segment of segments) {
    const segmentPoints = segment.points;
    if (segmentPoints.length >= 2) {
      const segmentStart = pointTimeMs(segmentPoints[0]);
      const segmentEnd = pointTimeMs(segmentPoints[segmentPoints.length - 1]);
      // 只扣除落在该轨迹段内部的实际暂停时间。>45 s 的暂停通常已经切成段，
      // 落在缺口里，不会被重复扣除。
      let pausedWithinSegment = 0;
      for (const pause of pauses) {
        pausedWithinSegment += Math.max(
          0,
          Math.min(segmentEnd, pause.endMs) - Math.max(segmentStart, pause.startMs)
        );
      }
      durationS += Math.max(0, (segmentEnd - segmentStart - pausedWithinSegment) / 1000);
    }
    for (let i = 1; i < segmentPoints.length; i++) {
      const a = segmentPoints[i - 1];
      const b = segmentPoints[i];
      distanceM += haversine(a.lat, a.lng, b.lat, b.lng);
      if (b.speed >= TRACK_POLICY.MOVING_SPEED_MS) {
        movingDurationS += Math.max(0, (pointTimeMs(b) - pointTimeMs(a)) / 1000);
      }
    }
  }

  if (segments.length === 0) {
    const start = Date.parse(startedAt);
    const end = endedAt ? Date.parse(endedAt) : Date.now();
    if (Number.isFinite(start) && Number.isFinite(end)) {
      durationS = Math.max(0, (end - start) / 1000 - pausedTotalMs / 1000);
    }
  }
  // 有点列时以轨迹段内时间跨度为准。离线补传的点可能早于服务端 startedAt，
  // 不能用服务端墙钟截断，否则会把一次完整运动误判成时长不足。

  return {
    distanceM,
    durationS,
    movingDurationS: Math.min(movingDurationS, durationS)
  };
}

/** 供测试和调试：某个运动层下当前点列的所有候选环段数量。 */
export function debugSegments(points, sport = 'run') {
  return buildSegments(points, sport).map((s) => ({
    startSeq: s.startSeq,
    endSeq: s.endSeq,
    count: s.points.length
  }));
}

export const CLOSURE_SPORT_CONFIG = SPORT_CONFIG;
