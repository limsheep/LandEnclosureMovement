import { Geometry, TrackPoint } from './Types';

/** 经纬度对。地图覆盖物与几何计算共用。 */
export class LatLng {
  latitude: number = 0;
  longitude: number = 0;

  constructor(latitude: number, longitude: number) {
    this.latitude = latitude;
    this.longitude = longitude;
  }
}

/**
 * 球面几何工具。全部输入为 WGS84 经纬度（度），距离单位米，面积单位平方米。
 * 只用于客户端预览与绘制；领地裁决在服务端，以服务端结果为准。
 */
export class Geo {
  static readonly EARTH_RADIUS_M: number = 6371008.8;
  static readonly DEG_TO_RAD: number = Math.PI / 180.0;

  /** 大圆距离（haversine）。 */
  static distance(aLat: number, aLng: number, bLat: number, bLng: number): number {
    const lat1 = aLat * Geo.DEG_TO_RAD;
    const lat2 = bLat * Geo.DEG_TO_RAD;
    const dLat = (bLat - aLat) * Geo.DEG_TO_RAD;
    const dLng = (bLng - aLng) * Geo.DEG_TO_RAD;
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
    return 2 * Geo.EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  static distancePoints(a: TrackPoint, b: TrackPoint): number {
    return Geo.distance(a.lat, a.lng, b.lat, b.lng);
  }

  /** 从 A 指向 B 的方位角（度，正北 0，顺时针 0–360）。方向标旋转用。 */
  static bearing(aLat: number, aLng: number, bLat: number, bLng: number): number {
    const lat1 = aLat * Geo.DEG_TO_RAD;
    const lat2 = bLat * Geo.DEG_TO_RAD;
    const dLng = (bLng - aLng) * Geo.DEG_TO_RAD;
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) -
      Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    const deg = Math.atan2(y, x) / Geo.DEG_TO_RAD;
    return (deg + 360) % 360;
  }

  /** 折线长度。 */
  static polylineLength(points: TrackPoint[]): number {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += Geo.distancePoints(points[i - 1], points[i]);
    }
    return total;
  }

  /** 折线的平面近似长度，供抽稀与简化使用。 */
  static planarLength(points: LatLng[]): number {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += Geo.planarDistance(points[i - 1], points[i]);
    }
    return total;
  }

  /** 赤道附近等距投影的平面距离，只用于短距离比较。 */
  static planarDistance(a: LatLng, b: LatLng): number {
    const midLat = (a.latitude + b.latitude) / 2 * Geo.DEG_TO_RAD;
    const dx = (b.longitude - a.longitude) * Geo.DEG_TO_RAD * Geo.EARTH_RADIUS_M * Math.cos(midLat);
    const dy = (b.latitude - a.latitude) * Geo.DEG_TO_RAD * Geo.EARTH_RADIUS_M;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /**
   * 闭合环的球面面积。环为 [lng, lat] 数组，首尾不必重复。
   * 采用球面盈余近似：|Σ (λ2-λ1)(2+sinφ1+sinφ2)| * R² / 2。
   */
  static ringAreaM2(ring: number[][]): number {
    if (ring.length < 3) {
      return 0;
    }
    let sum = 0;
    for (let i = 0; i < ring.length; i++) {
      const p1 = ring[i];
      const p2 = ring[(i + 1) % ring.length];
      const lng1 = p1[0] * Geo.DEG_TO_RAD;
      const lng2 = p2[0] * Geo.DEG_TO_RAD;
      const lat1 = p1[1] * Geo.DEG_TO_RAD;
      const lat2 = p2[1] * Geo.DEG_TO_RAD;
      sum += (lng2 - lng1) * (2 + Math.sin(lat1) + Math.sin(lat2));
    }
    return Math.abs(sum) * Geo.EARTH_RADIUS_M * Geo.EARTH_RADIUS_M / 2;
  }

  static bboxOfRing(ring: number[][]): number[] {
    if (ring.length === 0) {
      return [0, 0, 0, 0];
    }
    let minLng = ring[0][0];
    let maxLng = ring[0][0];
    let minLat = ring[0][1];
    let maxLat = ring[0][1];
    for (const point of ring) {
      if (point[0] < minLng) {
        minLng = point[0];
      }
      if (point[0] > maxLng) {
        maxLng = point[0];
      }
      if (point[1] < minLat) {
        minLat = point[1];
      }
      if (point[1] > maxLat) {
        maxLat = point[1];
      }
    }
    return [minLng, minLat, maxLng, maxLat];
  }

  static bboxOfGeometry(geometry: Geometry): number[] {
    let box: number[] = [0, 0, 0, 0];
    let initialized = false;
    for (const polygon of geometry.coordinates) {
      for (const ring of polygon) {
        const ringBox = Geo.bboxOfRing(ring);
        if (!initialized) {
          box = ringBox;
          initialized = true;
        } else {
          box[0] = Math.min(box[0], ringBox[0]);
          box[1] = Math.min(box[1], ringBox[1]);
          box[2] = Math.max(box[2], ringBox[2]);
          box[3] = Math.max(box[3], ringBox[3]);
        }
      }
    }
    return box;
  }

  /** 第一个多边形的外环。战报卡与地图截图都按这一圈取形状。 */
  static outerRing(geometry: Geometry): number[][] {
    if (geometry.coordinates.length === 0 || geometry.coordinates[0].length === 0) {
      return [];
    }
    return geometry.coordinates[0][0];
  }

  /** 外环转成 LatLng 列表，Map Kit 用。 */
  static ringToLatLngs(ring: number[][]): LatLng[] {
    const list: LatLng[] = [];
    for (const point of ring) {
      list.push(new LatLng(point[1], point[0]));
    }
    return list;
  }

  /** 射线法判断点是否在环内（忽略洞）。 */
  static pointInRing(lng: number, lat: number, ring: number[][]): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i++) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      const intersects = ((yi > lat) !== (yj > lat)) &&
        (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
      if (intersects) {
        inside = !inside;
      }
    }
    return inside;
  }

  /** 点到线段的平面距离，用于判断“离可收口点还有多远”。 */
  static distanceToSegmentM(lng: number, lat: number, aLng: number, aLat: number,
    bLng: number, bLat: number): number {
    const midLat = (aLat + bLat) / 2 * Geo.DEG_TO_RAD;
    const scaleX = Geo.DEG_TO_RAD * Geo.EARTH_RADIUS_M * Math.cos(midLat);
    const scaleY = Geo.DEG_TO_RAD * Geo.EARTH_RADIUS_M;
    const ax = (aLng - lng) * scaleX;
    const ay = (aLat - lat) * scaleY;
    const bx = (bLng - lng) * scaleX;
    const by = (bLat - lat) * scaleY;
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

  /** 两线段是否相交（不含端点相接的退化情况）。 */
  static segmentsCross(aLng: number, aLat: number, bLng: number, bLat: number,
    cLng: number, cLat: number, dLng: number, dLat: number): boolean {
    const d1 = Geo.orientation(cLng, cLat, dLng, dLat, aLng, aLat);
    const d2 = Geo.orientation(cLng, cLat, dLng, dLat, bLng, bLat);
    const d3 = Geo.orientation(aLng, aLat, bLng, bLat, cLng, cLat);
    const d4 = Geo.orientation(aLng, aLat, bLng, bLat, dLng, dLat);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
      ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  }

  private static orientation(aLng: number, aLat: number, bLng: number, bLat: number,
    cLng: number, cLat: number): number {
    const value = (bLng - aLng) * (cLat - aLat) - (bLat - aLat) * (cLng - aLng);
    if (Math.abs(value) < 1e-14) {
      return 0;
    }
    return value > 0 ? 1 : -1;
  }

  /** 环是否简单（不自交）。 */
  static isSimpleRing(ring: number[][]): boolean {
    const n = ring.length;
    if (n < 4) {
      return false;
    }
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      for (let j = i + 1; j < n; j++) {
        if (j === i || j === (i + 1) % n || (j + 1) % n === i) {
          continue;
        }
        const c = ring[j];
        const d = ring[(j + 1) % n];
        if (Geo.segmentsCross(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1])) {
          return false;
        }
      }
    }
    return true;
  }

  /** 经纬度数组的质心（简单平均），用于放“我”字标记。 */
  static centroidOfRing(ring: number[][]): LatLng {
    let lng = 0;
    let lat = 0;
    if (ring.length === 0) {
      return new LatLng(0, 0);
    }
    for (const point of ring) {
      lng += point[0];
      lat += point[1];
    }
    return new LatLng(lat / ring.length, lng / ring.length);
  }

  /**
   * Douglas-Peucker 简化，容差按米折算为经纬度。
   * 单环最多保留 maxPoints 个点（PRD 7.1 简化容差 5 m / 400 顶点）。
   */
  static simplifyRing(ring: number[][], toleranceM: number, maxPoints: number): number[][] {
    const closed = ring.length > 0 &&
      (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]);
    const source: number[][] = closed ? ring.concat([ring[0]]) : ring.slice();
    const kept = Geo.douglasPeucker(source, toleranceM);
    let result = kept;
    if (closed && result.length > 1) {
      result = result.slice(0, result.length - 1);
    }
    while (result.length > maxPoints && result.length > 3) {
      result = Geo.halveRing(result);
    }
    return result;
  }

  private static douglasPeucker(points: number[][], toleranceM: number): number[][] {
    if (points.length < 3) {
      return points.slice();
    }
    const keep: boolean[] = new Array<boolean>(points.length).fill(false);
    keep[0] = true;
    keep[points.length - 1] = true;
    const stack: number[] = [0, points.length - 1];
    while (stack.length > 0) {
      const end = stack.pop() as number;
      const start = stack.pop() as number;
      if (end - start < 2) {
        continue;
      }
      const a = new LatLng(points[start][1], points[start][0]);
      let maxDistance = 0;
      let bestIndex = -1;
      for (let i = start + 1; i < end; i++) {
        const p = new LatLng(points[i][1], points[i][0]);
        const d = Geo.planarDistanceToSegment(p, a, new LatLng(points[end][1], points[end][0]));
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
    const out: number[][] = [];
    for (let i = 0; i < points.length; i++) {
      if (keep[i]) {
        out.push(points[i]);
      }
    }
    return out;
  }

  private static planarDistanceToSegment(p: LatLng, a: LatLng, b: LatLng): number {
    const midLat = (a.latitude + b.latitude) / 2 * Geo.DEG_TO_RAD;
    const scaleX = Geo.DEG_TO_RAD * Geo.EARTH_RADIUS_M * Math.cos(midLat);
    const scaleY = Geo.DEG_TO_RAD * Geo.EARTH_RADIUS_M;
    const ax = (a.longitude - p.longitude) * scaleX;
    const ay = (a.latitude - p.latitude) * scaleY;
    const bx = (b.longitude - p.longitude) * scaleX;
    const by = (b.latitude - p.latitude) * scaleY;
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

  private static halveRing(ring: number[][]): number[][] {
    const out: number[][] = [];
    for (let i = 0; i < ring.length; i += 2) {
      out.push(ring[i]);
    }
    return out;
  }

  /** 区域是否包含该点（任意多边形、任意环）。 */
  static geometryContains(geometry: Geometry, lat: number, lng: number): boolean {
    for (const polygon of geometry.coordinates) {
      if (polygon.length > 0 && Geo.pointInRing(lng, lat, polygon[0])) {
        let inHole = false;
        for (let i = 1; i < polygon.length; i++) {
          if (Geo.pointInRing(lng, lat, polygon[i])) {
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
}
