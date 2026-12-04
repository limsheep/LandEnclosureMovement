/**
 * PRD 7.1 速度校验。
 *
 * 分母只计移动点（瞬时速度 ≥ 0.5 km/h）。落在该层速度带外的移动点占比
 * 大于 20%，或出现连续 10 秒超速污染，本次运动保存、领地不发放。
 * 瞬时速度取客户端上传的 speed（m/s）；2.0 增加坐标推算交叉校验：
 * 上报速度明显快于相邻点距离/时间推算（>30%）的移动点占比 >20% 时拒绝。
 * speed 为 0 的点按静止点处理，不计入分母，也不参与交叉校验。
 */

import { TRACK_POLICY, sportConfig } from './config.js';
import { haversine } from './geo.js';

export function checkSpeed(points, sport) {
  const cfg = sportConfig(sport);
  const minMs = cfg.speedBandMinKmh / 3.6;
  const maxMs = cfg.speedBandMaxKmh / 3.6;
  const overMs = cfg.overSpeedKmh / 3.6;

  const valid = [];
  for (const point of points) {
    const accuracy = Number(point.accuracy);
    if (!Number.isFinite(accuracy) || accuracy > TRACK_POLICY.MAX_ACCURACY_M) {
      continue;
    }
    const speed = Number(point.speed);
    if (!Number.isFinite(speed) || speed < 0) {
      continue;
    }
    valid.push({ ...point, speed });
  }

  const moving = valid.filter((point) => point.speed >= TRACK_POLICY.MOVING_SPEED_MS);
  const outOfBand = moving.filter((point) => point.speed < minMs || point.speed > maxMs);
  const ratio = moving.length === 0 ? 0 : outOfBand.length / moving.length;
  const bandFailed = ratio > TRACK_POLICY.OUT_OF_BAND_RATIO;

  // PRD 2.0 交叉校验：上报速度与坐标推算速度偏差 >30% 的移动点占比 >20%，
  // 视为速度数据不可信。只在同一段、时间/距离未断开的相邻点之间比较。
  let deviationCount = 0;
  let crossChecked = 0;
  let previous = null;
  for (const point of valid) {
    if (previous === null || previous.segment !== point.segment) {
      previous = point;
      continue;
    }
    const t = Number.isFinite(point.tMs) ? point.tMs : Date.parse(point.t);
    const prevT = Number.isFinite(previous.tMs) ? previous.tMs : Date.parse(previous.t);
    const dtS = (t - prevT) / 1000;
    if (!Number.isFinite(dtS) || dtS <= 0 || dtS * 1000 > TRACK_POLICY.GAP_TIME_MS) {
      previous = point;
      continue;
    }
    const distance = haversine(previous.lat, previous.lng, point.lat, point.lng);
    if (distance > TRACK_POLICY.GAP_DISTANCE_M) {
      previous = point;
      continue;
    }
    if (point.speed < TRACK_POLICY.MOVING_SPEED_MS) {
      // 上报为静止点不参与交叉校验；静止点仍由速度带/连续超速规则处理。
      previous = point;
      continue;
    }
    const derived = distance / dtS;
    crossChecked += 1;
    // 只拦截“上报明显快于坐标推算”的刷速度；坐标比上报快通常是
    // 合成轨迹/设备平滑造成的，不据此判作弊，避免误杀正常记录。
    if (point.speed > derived * 1.3) {
      deviationCount += 1;
    }
    previous = point;
  }
  const crossCheckRatio = crossChecked === 0 ? 0 : deviationCount / crossChecked;
  const crossCheckFailed = crossChecked > 0 && crossCheckRatio > TRACK_POLICY.OUT_OF_BAND_RATIO;

  // 连续超速污染：按时间顺序累计，缺口 > 45 s 或速度回到阈值内则重新计数。
  let overSpeed = false;
  let runStartMs = null;
  let previousMs = null;
  let currentRunMs = 0;
  for (const point of valid) {
    const t = Number.isFinite(point.tMs) ? point.tMs : Date.parse(point.t);
    if (!Number.isFinite(t)) {
      continue;
    }
    const isOver = point.speed > overMs;
    if (!isOver) {
      runStartMs = null;
      previousMs = null;
      currentRunMs = 0;
      continue;
    }
    if (runStartMs === null || previousMs === null ||
      t - previousMs > TRACK_POLICY.GAP_TIME_MS || t <= previousMs) {
      runStartMs = t;
      currentRunMs = 0;
    } else {
      currentRunMs += t - previousMs;
    }
    previousMs = t;
    if (currentRunMs >= TRACK_POLICY.OVER_SPEED_WINDOW_MS) {
      overSpeed = true;
      break;
    }
  }

  return {
    ok: !bandFailed && !overSpeed && !crossCheckFailed,
    bandFailed,
    overSpeed,
    crossCheckFailed,
    crossCheckRatio,
    movingCount: moving.length,
    outOfBandCount: outOfBand.length,
    ratio,
    minKmh: cfg.speedBandMinKmh,
    maxKmh: cfg.speedBandMaxKmh,
    overKmh: cfg.overSpeedKmh
  };
}
