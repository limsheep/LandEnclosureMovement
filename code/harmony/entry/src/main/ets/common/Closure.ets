import { Sport, TrackPoint } from './Types';
import { Geo } from './Geo';
import { SportConfig, sportConfig } from './SportConfig';

/** 一次闭合判定得到的候选环。 */
export class ClosureCandidate {
  /** 环的起点在 points 中的下标。 */
  startIndex: number = 0;
  /** 环顶点，[lng, lat]。 */
  ring: number[][] = [];
  areaM2: number = 0;
  perimeterM: number = 0;
  /** 收口边长度（当前点与匹配点之间的距离）。 */
  gapM: number = 0;
  /** 路径周长与面积是否满足该运动的下限。 */
  eligible: boolean = false;
}

/** 运动中的收口提示。 */
export class ClosureHint {
  /** 距离已进入闭合阈值。 */
  withinThreshold: boolean = false;
  /** 距离可收口点还有多少米；已进入阈值时为 0。 */
  needCloserM: number = 0;
  /** 最近的一个较早轨迹点距离，无候选时为 -1。 */
  nearestEarlierM: number = -1;
  /** 候选环。检测到才非空。 */
  candidate: ClosureCandidate | null = null;
  /** 可展示的预计面积（候选环存在且面积大于 0）。 */
  previewAreaM2: number = 0;
}

/**
 * 收口检测器（PRD 7.3 的客户端预览实现）。
 *
 * 只处理“当前连续段”：暂停、丢星、跳点造成的分段互不相连。
 * 采用空间网格索引找阈值内的较早点，用前缀距离 O(1) 判断成环路径长度。
 * 服务端仍会用完整点列重算，客户端结果仅用于提示与待确认展示。
 */
export class ClosureDetector {
  private config: SportConfig;
  private points: TrackPoint[] = [];
  private prefix: number[] = [];
  private cells: Map<string, number[]> = new Map<string, number[]>();
  private cellDeg: number = 0.0015;
  private segment: number = 0;
  private segmentStartIndex: number = 0;
  private initialized: boolean = false;

  constructor(sport: Sport) {
    this.config = sportConfig(sport);
  }

  reset(): void {
    this.points = [];
    this.prefix = [];
    this.cells.clear();
    this.segment = 0;
    this.segmentStartIndex = 0;
    this.initialized = false;
  }

  /** 载入已经存在的一段轨迹（进程恢复后继续）。 */
  load(points: TrackPoint[]): void {
    this.reset();
    for (const point of points) {
      this.add(point);
    }
  }

  add(point: TrackPoint): void {
    if (!this.initialized) {
      this.initialized = true;
      this.segment = point.segment;
      this.segmentStartIndex = 0;
    }
    if (point.segment !== this.segment) {
      this.segment = point.segment;
      this.segmentStartIndex = this.points.length;
      this.cells.clear();
    }
    const previous = this.points.length > 0 ? this.points[this.points.length - 1] : null;
    let cumulative = this.points.length > 0 ? this.prefix[this.prefix.length - 1] : 0;
    if (previous !== null && previous.segment === point.segment) {
      cumulative += Geo.distancePoints(previous, point);
    }
    this.points.push(point);
    this.prefix.push(cumulative);
    const key = this.cellKey(point.lat, point.lng);
    const bucket = this.cells.get(key);
    if (bucket === undefined) {
      this.cells.set(key, [point.seq]);
    } else {
      bucket.push(point.seq);
    }
  }

  evaluate(): ClosureHint {
    const hint = new ClosureHint();
    const count = this.points.length;
    if (count < 2) {
      return hint;
    }
    const last = this.points[count - 1];
    const lastIndex = count - 1;
    const threshold = this.config.closeThresholdM;

    // 只把「路已经走够一圈长度」的更早轨迹点当成可收口目标。
    // 之前的实现把紧挨着当前点的上一点也算进来，导致提示永远是“再靠近 1 米”。
    let earliestIndex = -1;
    let nearestEarlierM = -1;
    let nearestEligibleM = -1;
    for (const seq of this.nearbySeqs(last.lat, last.lng)) {
      const index = this.indexOfSeq(seq);
      if (index < 0 || index >= lastIndex || index < this.segmentStartIndex) {
        continue;
      }
      if (this.points[index].segment !== last.segment) {
        continue;
      }
      const distance = Geo.distancePoints(this.points[index], last);
      if (nearestEarlierM < 0 || distance < nearestEarlierM) {
        nearestEarlierM = distance;
      }
      const pathLength = this.prefix[lastIndex] - this.prefix[index];
      if (pathLength < this.config.minLoopPathM) {
        continue;
      }
      if (nearestEligibleM < 0 || distance < nearestEligibleM) {
        nearestEligibleM = distance;
      }
      if (distance > threshold) {
        continue;
      }
      if (earliestIndex === -1 || index < earliestIndex) {
        earliestIndex = index;
      }
    }

    hint.nearestEarlierM = nearestEarlierM;
    if (earliestIndex < 0) {
      // 还差多少米到阈值，用最近的可收口点算；没有这样的点就不提示。
      if (nearestEligibleM > threshold) {
        hint.needCloserM = Math.ceil(nearestEligibleM - threshold);
      }
      return hint;
    }

    const ring: number[][] = [];
    for (let i = earliestIndex; i <= lastIndex; i++) {
      ring.push([this.points[i].lng, this.points[i].lat]);
    }
    const pathLength = this.prefix[lastIndex] - this.prefix[earliestIndex];
    const gap = Geo.distancePoints(this.points[earliestIndex], last);
    const candidate = new ClosureCandidate();
    candidate.startIndex = earliestIndex;
    candidate.ring = ring;
    candidate.gapM = gap;
    candidate.perimeterM = pathLength + gap;
    candidate.areaM2 = Geo.ringAreaM2(ring);
    candidate.eligible = candidate.perimeterM >= this.config.minPerimeterM &&
      candidate.areaM2 >= this.config.minAreaM2 &&
      candidate.areaM2 <= this.config.maxAreaM2 &&
      // 和服务端一致：先按 6 m 简化再判自交，否则 GPS 抖动会让正常的小圈判成自交。
      Geo.isSimpleRing(Geo.simplifyRing(ring, 6, 120));

    hint.withinThreshold = true;
    hint.needCloserM = 0;
    hint.candidate = candidate;
    hint.previewAreaM2 = candidate.areaM2;
    return hint;
  }

  /** 当前段的点，供上传与展示。 */
  currentSegmentPoints(): TrackPoint[] {
    return this.points.slice(this.segmentStartIndex);
  }

  private indexOfSeq(seq: number): number {
    // seq 从 0 连续递增，且与数组下标一致；防御性检查。
    if (seq >= 0 && seq < this.points.length && this.points[seq].seq === seq) {
      return seq;
    }
    for (let i = this.points.length - 1; i >= 0; i--) {
      if (this.points[i].seq === seq) {
        return i;
      }
    }
    return -1;
  }

  private nearbySeqs(lat: number, lng: number): number[] {
    const out: number[] = [];
    const cx = Math.floor(lng / this.cellDeg);
    const cy = Math.floor(lat / this.cellDeg);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = this.cells.get((cx + dx) + ':' + (cy + dy));
        if (bucket !== undefined) {
          for (const seq of bucket) {
            out.push(seq);
          }
        }
      }
    }
    return out;
  }

  private cellKey(lat: number, lng: number): string {
    return Math.floor(lng / this.cellDeg) + ':' + Math.floor(lat / this.cellDeg);
  }
}
