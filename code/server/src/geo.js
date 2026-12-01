/**
 * 球面 / 平面几何工具。
 *
 * 面积公式与客户端 Geo.ringAreaM2 完全一致（球面盈余近似），单位平方米。
 * 布尔运算交给 polygon-clipping（平面经纬度），只用于小范围城市级几何；
 * 面积、距离、阈值始终用球面 / 局部米制计算。
 */

import polygonClipping from 'polygon-clipping';
import { EARTH_RADIUS_M, DEG_TO_RAD, TRACK_POLICY } from './config.js';

const EPS = 1e-12;
const COORD_DECIMALS = 7;
const COORD_SCALE = 10 ** COORD_DECIMALS;

export function roundCoord(value) {
  return Math.round(value * COORD_SCALE) / COORD_SCALE;
}

export function isValidLngLat(lng, lat) {
  return Number.isFinite(lng) && Number.isFinite(lat) &&
    lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90;
}

export function sameCoord(a, b, epsilon = 1e-9) {
  return Math.abs(a[0] - b[0]) <= epsilon && Math.abs(a[1] - b[1]) <= epsilon;
}

export function haversine(aLat, aLng, bLat, bLng) {
  const lat1 = aLat * DEG_TO_RAD;
  const lat2 = bLat * DEG_TO_RAD;
  const dLat = (bLat - aLat) * DEG_TO_RAD;
  const dLng = (bLng - aLng) * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function distancePoints(a, b) {
  return haversine(a.lat, a.lng, b.lat, b.lng);
}

/** 局部等距投影距离，只用于短距离比较（抽稀、简化、3 m 合并）。 */
export function planarDistanceM(aLng, aLat, bLng, bLat) {
  const midLat = ((aLat + bLat) / 2) * DEG_TO_RAD;
  const dx = (bLng - aLng) * DEG_TO_RAD * EARTH_RADIUS_M * Math.cos(midLat);
  const dy = (bLat - aLat) * DEG_TO_RAD * EARTH_RADIUS_M;
  return Math.sqrt(dx * dx + dy * dy);
}

export function polylineLengthM(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += distancePoints(points[i - 1], points[i]);
  }
  return total;
}

/** 去掉连续重复点和闭合重复点，返回“开放环”（首尾不重复）。 */
export function cleanRing(ring) {
  const out = [];
  if (!Array.isArray(ring)) {
    return out;
  }
  for (const point of ring) {
    if (!Array.isArray(point) || point.length < 2) {
      continue;
    }
    const lng = Number(point[0]);
    const lat = Number(point[1]);
    if (!isValidLngLat(lng, lat)) {
      continue;
    }
    const p = [roundCoord(lng), roundCoord(lat)];
    if (out.length > 0 && sameCoord(out[out.length - 1], p)) {
      continue;
    }
    out.push(p);
  }
  while (out.length > 1 && sameCoord(out[0], out[out.length - 1])) {
    out.pop();
  }
  return out;
}

export function closeRing(ring) {
  const open = cleanRing(ring);
  if (open.length === 0) {
    return [];
  }
  const closed = open.map((p) => [p[0], p[1]]);
  closed.push([open[0][0], open[0][1]]);
  return closed;
}

/**
 * 闭合环的球面面积。环为 [lng, lat]，首尾不必重复。
 * 与客户端 Geo.ringAreaM2 同一公式。
 */
export function ringAreaM2(ring) {
  const open = cleanRing(ring);
  if (open.length < 3) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < open.length; i++) {
    const p1 = open[i];
    const p2 = open[(i + 1) % open.length];
    const lng1 = p1[0] * DEG_TO_RAD;
    const lng2 = p2[0] * DEG_TO_RAD;
    const lat1 = p1[1] * DEG_TO_RAD;
    const lat2 = p2[1] * DEG_TO_RAD;
    sum += (lng2 - lng1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return Math.abs(sum) * EARTH_RADIUS_M * EARTH_RADIUS_M / 2;
}

export function ringPerimeterM(ring) {
  const open = cleanRing(ring);
  if (open.length < 2) {
    return 0;
  }
  let total = 0;
  for (let i = 0; i < open.length; i++) {
    const a = open[i];
    const b = open[(i + 1) % open.length];
    total += haversine(a[1], a[0], b[1], b[0]);
  }
  return total;
}

export function polygonAreaM2(polygon) {
  if (!Array.isArray(polygon) || polygon.length === 0) {
    return 0;
  }
  const outer = ringAreaM2(polygon[0]);
  let holes = 0;
  for (let i = 1; i < polygon.length; i++) {
    holes += ringAreaM2(polygon[i]);
  }
  return Math.max(0, outer - holes);
}

export function geometryAreaM2(geometry) {
  if (!geometry) {
    return 0;
  }
  const multi = normalizeMultiPolygon(geometry);
  let total = 0;
  for (const polygon of multi.coordinates) {
    total += polygonAreaM2(polygon);
  }
  return total;
}

export function bboxOfRing(ring) {
  const open = cleanRing(ring);
  if (open.length === 0) {
    return [0, 0, 0, 0];
  }
  let minLng = open[0][0];
  let maxLng = open[0][0];
  let minLat = open[0][1];
  let maxLat = open[0][1];
  for (const point of open) {
    if (point[0] < minLng) minLng = point[0];
    if (point[0] > maxLng) maxLng = point[0];
    if (point[1] < minLat) minLat = point[1];
    if (point[1] > maxLat) maxLat = point[1];
  }
  return [minLng, minLat, maxLng, maxLat];
}

export function bboxOfGeometry(geometry) {
  const multi = normalizeMultiPolygon(geometry);
  let box = null;
  for (const polygon of multi.coordinates) {
    for (const ring of polygon) {
      const b = bboxOfRing(ring);
      if (ring.length === 0) {
        continue;
      }
      if (box === null) {
        box = b;
      } else {
        box[0] = Math.min(box[0], b[0]);
        box[1] = Math.min(box[1], b[1]);
        box[2] = Math.max(box[2], b[2]);
        box[3] = Math.max(box[3], b[3]);
      }
    }
  }
  return box ?? [0, 0, 0, 0];
}

export function bboxIntersects(a, b) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function pointInRing(lng, lat, ring) {
  const open = cleanRing(ring);
  let inside = false;
  for (let i = 0, j = open.length - 1; i < open.length; j = i, i++) {
    const xi = open[i][0];
    const yi = open[i][1];
    const xj = open[j][0];
    const yj = open[j][1];
    const intersects = ((yi > lat) !== (yj > lat)) &&
      (lng < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

export function geometryContains(geometry, lat, lng) {
  const multi = normalizeMultiPolygon(geometry);
  for (const polygon of multi.coordinates) {
    if (polygon.length > 0 && pointInRing(lng, lat, polygon[0])) {
      let inHole = false;
      for (let i = 1; i < polygon.length; i++) {
        if (pointInRing(lng, lat, polygon[i])) {
          inHole = true;
          break;
        }
      }
      if (!inHole) {
        return true;
      }
    }
  }
  return false;
}

function orientation(aLng, aLat, bLng, bLat, cLng, cLat) {
  const value = (bLng - aLng) * (cLat - aLat) - (bLat - aLat) * (cLng - aLng);
  if (Math.abs(value) < EPS) {
    return 0;
  }
  return value > 0 ? 1 : -1;
}

/** 两线段是否交叉（不含端点相接的退化情况，与客户端一致）。 */
export function segmentsCross(aLng, aLat, bLng, bLat, cLng, cLat, dLng, dLat) {
  const d1 = orientation(cLng, cLat, dLng, dLat, aLng, aLat);
  const d2 = orientation(cLng, cLat, dLng, dLat, bLng, bLat);
  const d3 = orientation(aLng, aLat, bLng, bLat, cLng, cLat);
  const d4 = orientation(aLng, aLat, bLng, bLat, dLng, dLat);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * 线段交点。返回 { x, y, t, u, proper }，无交点返回 null。
 * proper 为真表示交点严格落在两条线段内部（自交拆分用）。
 */
export function segmentIntersection(a, b, c, d) {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-15) {
    return null;
  }
  const qpx = c[0] - a[0];
  const qpy = c[1] - a[1];
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t < -1e-12 || t > 1 + 1e-12 || u < -1e-12 || u > 1 + 1e-12) {
    return null;
  }
  return {
    x: roundCoord(a[0] + t * rx),
    y: roundCoord(a[1] + t * ry),
    t,
    u,
    proper: t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9
  };
}

export function isSimpleRing(ring) {
  const open = cleanRing(ring);
  const n = open.length;
  if (n < 3) {
    return false;
  }
  for (let i = 0; i < n; i++) {
    const a = open[i];
    const b = open[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (j === i || j === (i + 1) % n || (j + 1) % n === i) {
        continue;
      }
      const c = open[j];
      const d = open[(j + 1) % n];
      if (segmentIntersection(a, b, c, d)) {
        return false;
      }
    }
  }
  return true;
}

function pointSegmentDistanceM(pLng, pLat, aLng, aLat, bLng, bLat) {
  const midLat = ((aLat + bLat) / 2) * DEG_TO_RAD;
  const scaleX = DEG_TO_RAD * EARTH_RADIUS_M * Math.cos(midLat);
  const scaleY = DEG_TO_RAD * EARTH_RADIUS_M;
  const ax = (aLng - pLng) * scaleX;
  const ay = (aLat - pLat) * scaleY;
  const bx = (bLng - pLng) * scaleX;
  const by = (bLat - pLat) * scaleY;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = -(ax * dx + ay * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const px = ax + t * dx;
  const py = ay + t * dy;
  return Math.sqrt(px * px + py * py);
}

function segmentDistanceM(a, b, c, d) {
  if (segmentIntersection(a, b, c, d)) {
    return 0;
  }
  return Math.min(
    pointSegmentDistanceM(a[0], a[1], c[0], c[1], d[0], d[1]),
    pointSegmentDistanceM(b[0], b[1], c[0], c[1], d[0], d[1]),
    pointSegmentDistanceM(c[0], c[1], a[0], a[1], b[0], b[1]),
    pointSegmentDistanceM(d[0], d[1], a[0], a[1], b[0], b[1])
  );
}

/** 两个几何边界之间的最小距离（米）。用于 3 m 内合并。 */
export function geometryBoundaryDistanceM(a, b) {
  const ga = normalizeMultiPolygon(a);
  const gb = normalizeMultiPolygon(b);
  let min = Infinity;
  for (const polyA of ga.coordinates) {
    for (const ringA of polyA) {
      const openA = cleanRing(ringA);
      for (const polyB of gb.coordinates) {
        for (const ringB of polyB) {
          const openB = cleanRing(ringB);
          for (let i = 0; i < openA.length; i++) {
            const a1 = openA[i];
            const a2 = openA[(i + 1) % openA.length];
            for (let j = 0; j < openB.length; j++) {
              const b1 = openB[j];
              const b2 = openB[(j + 1) % openB.length];
              const d = segmentDistanceM(a1, a2, b1, b2);
              if (d < min) {
                min = d;
                if (min === 0) {
                  return 0;
                }
              }
            }
          }
        }
      }
    }
  }
  return Number.isFinite(min) ? min : Infinity;
}

function projectPointToSegment(p, a, b) {
  const midLat = ((a[1] + b[1]) / 2) * DEG_TO_RAD;
  const scaleX = DEG_TO_RAD * EARTH_RADIUS_M * Math.cos(midLat);
  const scaleY = DEG_TO_RAD * EARTH_RADIUS_M;
  const ax = (a[0] - p[0]) * scaleX;
  const ay = (a[1] - p[1]) * scaleY;
  const bx = (b[0] - p[0]) * scaleX;
  const by = (b[1] - p[1]) * scaleY;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = -(ax * dx + ay * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }
  const lng = a[0] + (b[0] - a[0]) * t;
  const lat = a[1] + (b[1] - a[1]) * t;
  return {
    point: [roundCoord(lng), roundCoord(lat)],
    t,
    distanceM: planarDistanceM(p[0], p[1], lng, lat)
  };
}

/**
 * 两个几何边界最近的一对点。用于“边界相距 3 m 内合并”时补一条细连接带，
 * 让合并后的领地几何真正连通（polygon-clipping 不会自动抹平 2 m 缝隙）。
 */
export function closestBoundaryPair(a, b) {
  const ga = normalizeMultiPolygon(a);
  const gb = normalizeMultiPolygon(b);
  let best = null;

  for (const polyA of ga.coordinates) {
    for (const ringA of polyA) {
      const openA = cleanRing(ringA);
      for (const polyB of gb.coordinates) {
        for (const ringB of polyB) {
          const openB = cleanRing(ringB);
          for (let i = 0; i < openA.length; i++) {
            const a1 = openA[i];
            const a2 = openA[(i + 1) % openA.length];
            for (let j = 0; j < openB.length; j++) {
              const b1 = openB[j];
              const b2 = openB[(j + 1) % openB.length];
              const hit = segmentIntersection(a1, a2, b1, b2);
              if (hit) {
                return {
                  a: [hit.x, hit.y],
                  b: [hit.x, hit.y],
                  distanceM: 0
                };
              }
              const candidates = [
                { pa: a1, projected: projectPointToSegment(a1, b1, b2) },
                { pa: a2, projected: projectPointToSegment(a2, b1, b2) },
                { pb: b1, projected: projectPointToSegment(b1, a1, a2), swap: true },
                { pb: b2, projected: projectPointToSegment(b2, a1, a2), swap: true }
              ];
              for (const candidate of candidates) {
                const distance = candidate.projected.distanceM;
                if (best === null || distance < best.distanceM) {
                  if (candidate.swap) {
                    best = {
                      a: candidate.projected.point,
                      b: candidate.pb,
                      distanceM: distance
                    };
                  } else {
                    best = {
                      a: candidate.pa,
                      b: candidate.projected.point,
                      distanceM: distance
                    };
                  }
                }
              }
            }
          }
        }
      }
    }
  }
  return best;
}

/**
 * 在两点之间生成一条宽 2 * halfWidthM 的细连接带（四边形环）。
 * 只用于 3 m 内的自有领地合并，面积增加不超过几平方米。
 */
export function bridgePolygon(a, b, halfWidthM = 0.35) {
  const midLat = ((a[1] + b[1]) / 2) * DEG_TO_RAD;
  const scaleX = DEG_TO_RAD * EARTH_RADIUS_M * Math.cos(midLat);
  const scaleY = DEG_TO_RAD * EARTH_RADIUS_M;
  const dx = (b[0] - a[0]) * scaleX;
  const dy = (b[1] - a[1]) * scaleY;
  const length = Math.sqrt(dx * dx + dy * dy);
  if (length < 1e-9) {
    return null;
  }
  const nx = (-dy / length) * halfWidthM;
  const ny = (dx / length) * halfWidthM;
  const dLng = nx / scaleX;
  const dLat = ny / scaleY;
  const ring = [
    [a[0] + dLng, a[1] + dLat],
    [b[0] + dLng, b[1] + dLat],
    [b[0] - dLng, b[1] - dLat],
    [a[0] - dLng, a[1] - dLat]
  ].map((point) => [roundCoord(point[0]), roundCoord(point[1])]);
  return { type: 'MultiPolygon', coordinates: [[closeRing(ring)]] };
}

/** Douglas-Peucker 简化，容差按米，单环最多 maxPoints 个点。 */
export function simplifyRing(ring, toleranceM, maxPoints = TRACK_POLICY.SIMPLIFY_MAX_POINTS) {
  const open = cleanRing(ring);
  if (open.length <= 3) {
    return open;
  }
  const source = open.concat([open[0]]);
  let kept = douglasPeucker(source, toleranceM);
  if (kept.length > 1) {
    kept = kept.slice(0, kept.length - 1);
  }
  while (kept.length > maxPoints && kept.length > 3) {
    const halved = [];
    for (let i = 0; i < kept.length; i += 2) {
      halved.push(kept[i]);
    }
    kept = halved;
  }
  return kept;
}

function douglasPeucker(points, toleranceM) {
  if (points.length < 3) {
    return points.slice();
  }
  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack = [0, points.length - 1];
  while (stack.length > 0) {
    const end = stack.pop();
    const start = stack.pop();
    if (end - start < 2) {
      continue;
    }
    let maxDistance = 0;
    let bestIndex = -1;
    const a = points[start];
    const b = points[end];
    for (let i = start + 1; i < end; i++) {
      const d = pointSegmentDistanceM(points[i][0], points[i][1], a[0], a[1], b[0], b[1]);
      if (d > maxDistance) {
        maxDistance = d;
        bestIndex = i;
      }
    }
    if (bestIndex !== -1 && maxDistance > toleranceM) {
      keep[bestIndex] = true;
      stack.push(start, bestIndex, bestIndex, end);
    }
  }
  const out = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) {
      out.push(points[i]);
    }
  }
  return out;
}

export function simplifyGeometry(geometry, toleranceM, maxPoints = TRACK_POLICY.SIMPLIFY_MAX_POINTS) {
  const multi = normalizeMultiPolygon(geometry);
  const polygons = [];
  for (const polygon of multi.coordinates) {
    const rings = [];
    for (const ring of polygon) {
      const simplified = simplifyRing(ring, toleranceM, maxPoints);
      if (simplified.length >= 3) {
        rings.push(closeRing(simplified));
      }
    }
    if (rings.length > 0) {
      polygons.push(rings);
    }
  }
  return cleanMultiPolygon({ type: 'MultiPolygon', coordinates: polygons });
}

export function emptyMultiPolygon() {
  return { type: 'MultiPolygon', coordinates: [] };
}

/** 统一成 MultiPolygon（开放环 -> 闭合环），不改变几何。 */
export function normalizeMultiPolygon(geometry) {
  if (!geometry) {
    return emptyMultiPolygon();
  }
  let polygons;
  if (Array.isArray(geometry)) {
    // 接受 polygon-clipping 的 MultiPolygon：Array<Polygon>。
    if (geometry.length === 0) {
      return emptyMultiPolygon();
    }
    polygons = Array.isArray(geometry[0]) && Array.isArray(geometry[0][0]) && Array.isArray(geometry[0][0][0])
      ? geometry
      : [geometry];
  } else if (geometry.type === 'Feature' && geometry.geometry) {
    return normalizeMultiPolygon(geometry.geometry);
  } else if (geometry.type === 'Polygon') {
    polygons = [geometry.coordinates];
  } else if (geometry.type === 'MultiPolygon') {
    polygons = geometry.coordinates;
  } else {
    return emptyMultiPolygon();
  }
  const cleaned = [];
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || polygon.length === 0) {
      continue;
    }
    const rings = [];
    for (const ring of polygon) {
      const closed = closeRing(ring);
      if (closed.length >= 4) {
        rings.push(closed);
      }
    }
    if (rings.length > 0) {
      cleaned.push(rings);
    }
  }
  return { type: 'MultiPolygon', coordinates: cleaned };
}

/** 清理布尔运算结果：去掉退化环、极小面积组件与极小洞。 */
export function cleanMultiPolygon(geometry) {
  const multi = normalizeMultiPolygon(geometry);
  const polygons = [];
  for (const polygon of multi.coordinates) {
    if (polygon.length === 0) {
      continue;
    }
    const outer = closeRing(polygon[0]);
    if (outer.length < 4) {
      continue;
    }
    const outerArea = ringAreaM2(outer);
    if (outerArea < TRACK_POLICY.GEOMETRY_EPSILON_M2) {
      continue;
    }
    const rings = [outer];
    for (let i = 1; i < polygon.length; i++) {
      const hole = closeRing(polygon[i]);
      if (hole.length >= 4 && ringAreaM2(hole) >= TRACK_POLICY.GEOMETRY_EPSILON_M2) {
        rings.push(hole);
      }
    }
    polygons.push(rings);
  }
  return { type: 'MultiPolygon', coordinates: polygons };
}

function toClippingMulti(geometry) {
  const multi = cleanMultiPolygon(geometry);
  if (multi.coordinates.length === 0) {
    return null;
  }
  return multi.coordinates;
}

export function unionGeometries(geometries) {
  const inputs = geometries.map(toClippingMulti).filter((g) => g !== null);
  if (inputs.length === 0) {
    return emptyMultiPolygon();
  }
  const result = inputs.length === 1
    ? inputs[0]
    : polygonClipping.union(inputs[0], ...inputs.slice(1));
  return cleanMultiPolygon(result);
}

export function intersectionGeometries(a, b) {
  const ga = toClippingMulti(a);
  const gb = toClippingMulti(b);
  if (ga === null || gb === null) {
    return emptyMultiPolygon();
  }
  return cleanMultiPolygon(polygonClipping.intersection(ga, gb));
}

export function differenceGeometries(a, b) {
  const ga = toClippingMulti(a);
  if (ga === null) {
    return emptyMultiPolygon();
  }
  const gb = toClippingMulti(b);
  if (gb === null) {
    return cleanMultiPolygon(ga);
  }
  return cleanMultiPolygon(polygonClipping.difference(ga, gb));
}

export function intersectionAreaM2(a, b) {
  return geometryAreaM2(intersectionGeometries(a, b));
}

export function geometriesIntersect(a, b) {
  return intersectionAreaM2(a, b) > TRACK_POLICY.GEOMETRY_EPSILON_M2;
}

/** 按 polygon 组件拆分 MultiPolygon（每个组件的洞保留在组件内）。 */
export function splitPolygonComponents(geometry) {
  const multi = cleanMultiPolygon(geometry);
  return multi.coordinates.map((polygon) => ({ type: 'MultiPolygon', coordinates: [polygon] }));
}

/** 面积加权的几何中心（经纬度），用于城市归属。 */
export function geometryCentroid(geometry) {
  const multi = normalizeMultiPolygon(geometry);
  let totalArea = 0;
  let sumX = 0;
  let sumY = 0;
  let fallbackX = 0;
  let fallbackY = 0;
  let fallbackCount = 0;
  for (const polygon of multi.coordinates) {
    if (polygon.length === 0) {
      continue;
    }
    const ring = cleanRing(polygon[0]);
    fallbackCount += ring.length;
    for (const point of ring) {
      fallbackX += point[0];
      fallbackY += point[1];
    }
    if (ring.length < 3) {
      continue;
    }
    let twiceArea = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < ring.length; i++) {
      const p1 = ring[i];
      const p2 = ring[(i + 1) % ring.length];
      const cross = p1[0] * p2[1] - p2[0] * p1[1];
      twiceArea += cross;
      cx += (p1[0] + p2[0]) * cross;
      cy += (p1[1] + p2[1]) * cross;
    }
    if (Math.abs(twiceArea) > EPS) {
      const area = Math.abs(twiceArea) / 2;
      totalArea += area;
      sumX += (cx / (3 * twiceArea)) * area;
      sumY += (cy / (3 * twiceArea)) * area;
    }
  }
  if (totalArea > 0) {
    return { lng: sumX / totalArea, lat: sumY / totalArea };
  }
  if (fallbackCount > 0) {
    return { lng: fallbackX / fallbackCount, lat: fallbackY / fallbackCount };
  }
  return { lng: 0, lat: 0 };
}

/**
 * 从几何中取一个代表性点（最大的外环质心）。
 * 用于领地详情和城市归属的稳定展示。
 */
export function representativePoint(geometry) {
  const multi = normalizeMultiPolygon(geometry);
  let best = null;
  let bestArea = -1;
  for (const polygon of multi.coordinates) {
    if (polygon.length === 0) {
      continue;
    }
    const area = ringAreaM2(polygon[0]);
    if (area > bestArea) {
      bestArea = area;
      best = geometryCentroid({ type: 'MultiPolygon', coordinates: [polygon] });
    }
  }
  return best ?? { lng: 0, lat: 0 };
}
