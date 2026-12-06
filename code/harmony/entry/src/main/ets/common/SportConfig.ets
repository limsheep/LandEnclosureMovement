import { Sport } from './Types';

/**
 * PRD 7.1 规范性常量。任何一处使用阈值都必须取自这里，避免三层写死不同数字。
 */
export class SportConfig {
  sport: Sport = Sport.Run;
  /** 闭合阈值：新点与较早轨迹点的距离小于该值时允许收口。 */
  closeThresholdM: number = 30;
  /** 最短周长：闭合区域周长的下限。 */
  minPerimeterM: number = 400;
  /** 最小面积 m²。 */
  minAreaM2: number = 2000;
  /** 单次最大面积 m²。 */
  maxAreaM2: number = 2000000;
  /** 速度带下限 km/h。 */
  speedBandMinKmh: number = 6;
  /** 速度带上限 km/h。 */
  speedBandMaxKmh: number = 25;
  /** 超速污染阈值 km/h（连续 10 秒）。 */
  overSpeedKmh: number = 35;
  /** 成环最短路径 = 最短周长 * 0.8，且不低于 200 m。 */
  minLoopPathM: number = 320;
  /** 是否使用配速（跑步、步行）而不是速度（骑行）。 */
  usePace: boolean = true;
}

export function sportConfig(sport: Sport): SportConfig {
  const cfg = new SportConfig();
  cfg.sport = sport;
  if (sport === Sport.Ride) {
    cfg.closeThresholdM = 40;
    cfg.minPerimeterM = 1000;
    cfg.minAreaM2 = 8000;
    cfg.maxAreaM2 = 20000000;
    cfg.speedBandMinKmh = 8;
    cfg.speedBandMaxKmh = 50;
    cfg.overSpeedKmh = 70;
    cfg.usePace = false;
  } else if (sport === Sport.Walk) {
    // 步行的圈通常很小（绕一个街区 200–250 m）。和服务端 config.js 保持一致：
    // 放宽到 150 m / 500 m²，否则「走回来了」也会被判成未闭合。
    cfg.closeThresholdM = 35;
    cfg.minPerimeterM = 150;
    cfg.minAreaM2 = 500;
    cfg.maxAreaM2 = 1000000;
    cfg.speedBandMinKmh = 2;
    cfg.speedBandMaxKmh = 8;
    cfg.overSpeedKmh = 12;
    cfg.usePace = true;
  } else {
    cfg.closeThresholdM = 30;
    cfg.minPerimeterM = 400;
    cfg.minAreaM2 = 2000;
    cfg.maxAreaM2 = 2000000;
    cfg.speedBandMinKmh = 6;
    cfg.speedBandMaxKmh = 25;
    cfg.overSpeedKmh = 35;
    cfg.usePace = true;
  }
  cfg.minLoopPathM = Math.max(150, cfg.minPerimeterM * 0.8);
  return cfg;
}

/** 赛季计分规则（与服务端 `code/server/src/season.js` 保持一致，规则页要能查到）。 */
export class SeasonRules {
  /** 净增或从别人手里拿到的最小面积，低于此值不给分。 */
  static readonly MIN_GAIN_M2: number = 50;
  /** 基础分。 */
  static readonly BASE_POINTS: number = 10;
  /** 每多少 m² 加 1 分。 */
  static readonly AREA_STEP_M2: number = 2000;
  /** 单次发放上限。 */
  static readonly GRANT_MAX: number = 30;
  /** 整块夺回每块加的分。 */
  static readonly PER_WHOLE_POINTS: number = 15;
  /** 整块夺回加分上限。 */
  static readonly TRANSFER_MAX: number = 45;
  /** 失去后还能算夺回的天数。 */
  static readonly RECLAIM_DAYS: number = 7;
  /** 夺回判定：与失地几何相交比例下限。 */
  static readonly RECLAIM_RATIO: number = 0.5;
}

/** 共用常量（不随运动层变化）。 */
export class TrackPolicy {
  /** 水平精度差于该值的点丢弃。 */
  static readonly MAX_ACCURACY_M: number = 40;
  /** 抽稀间距：与上一个保留点距离更近则不新增顶点。 */
  static readonly THINNING_M: number = 4;
  /** 目标采样间隔。 */
  static readonly SAMPLE_INTERVAL_MS: number = 1000;
  /** 时间间隔超过该值切开分段。 */
  static readonly GAP_TIME_MS: number = 45000;
  /** 相邻保留点距离超过该值切开分段。 */
  static readonly GAP_DISTANCE_M: number = 80;
  /** 旧领地 95% 及以上落在新圈内则整块划转。 */
  static readonly WHOLE_TRANSFER_RATIO: number = 0.95;
  /** 原主被切后小于该值的碎片删除。 */
  static readonly FRAGMENT_MIN_M2: number = 1;
  /** 自有领地边界相距在该值内则合并。 */
  static readonly MERGE_DISTANCE_M: number = 3;
  /** 最短运动时长。 */
  static readonly MIN_DURATION_S: number = 60;
  /** 单次最长时间。 */
  static readonly MAX_DURATION_S: number = 8 * 3600;
  /** 单次点数上限。 */
  static readonly MAX_POINTS: number = 20000;
  /** 移动点判定下限。 */
  static readonly MOVING_SPEED_MS: number = 0.5 / 3.6;
  /** 静止自动暂停时长（跑步、步行）。 */
  static readonly AUTO_PAUSE_MS: number = 90000;
  /** 速度带外移动点占比上限。 */
  static readonly OUT_OF_BAND_RATIO: number = 0.2;
  /** 超速污染持续时长。 */
  static readonly OVER_SPEED_WINDOW_MS: number = 10000;
  /** 地图缩放级别低于该值时只返回大面积领地。 */
  static readonly SIMPLIFY_ZOOM: number = 12;
  /** 简化阈值：小于 0.05 km² 的领地不返回。 */
  static readonly SIMPLIFY_MIN_AREA_M2: number = 50000;
  /** 单次视野最多返回的领地数。 */
  static readonly MAX_TERRITORIES: number = 300;
  /** 上传批量：点数。 */
  static readonly UPLOAD_BATCH_POINTS: number = 20;
  /** 上传批量：时间。 */
  static readonly UPLOAD_BATCH_MS: number = 10000;
}
