/**
 * PRD 7.1 速度校验。
 *
 * 分母只计移动点（瞬时速度 ≥ 0.5 km/h）。落在该层速度带外的移动点占比
 * 大于 20%，或出现连续 10 秒超速污染，本次运动保存、领地不发放。
 *
 * 瞬时速度取客户端上传的 speed（m/s）：这是设备定位给出的值，服务端只做
 * 规则裁决，不用坐标反推速度。speed 为 0 的点按静止点处理，不计入分母。
 */

import { TRACK_POLICY, sportConfig } from './config.js';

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
    ok: !bandFailed && !overSpeed,
    bandFailed,
    overSpeed,
    movingCount: moving.length,
    outOfBandCount: outOfBand.length,
    ratio,
    minKmh: cfg.speedBandMinKmh,
    maxKmh: cfg.speedBandMaxKmh,
    overKmh: cfg.overSpeedKmh
  };
}
