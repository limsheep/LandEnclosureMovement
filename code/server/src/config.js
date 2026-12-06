/**
 * PRD 7.1 规范性常量。
 *
 * 所有阈值只从这里取，避免结算、闭合、速度校验各写一套数字。
 * 客户端 SportConfig.ets 与本文件保持同一组值；服务端是唯一裁决方。
 */

export const EARTH_RADIUS_M = 6371008.8;
export const DEG_TO_RAD = Math.PI / 180;

/** 三个运动层。顺序固定，/me 的三个键都按这个顺序生成。 */
export const SPORTS = ['run', 'ride', 'walk'];

export const SPORT_LABELS = {
  run: '跑步',
  ride: '骑行',
  walk: '步行'
};

/** 每层的规则常量（PRD 7.1 表）。 */
export const SPORT_CONFIG = {
  run: {
    sport: 'run',
    label: '跑步',
    closeThresholdM: 30,
    minPerimeterM: 400,
    minAreaM2: 2000,
    maxAreaM2: 2000000,
    speedBandMinKmh: 6,
    speedBandMaxKmh: 25,
    overSpeedKmh: 35,
    usePace: true
  },
  ride: {
    sport: 'ride',
    label: '骑行',
    closeThresholdM: 40,
    minPerimeterM: 1000,
    minAreaM2: 8000,
    maxAreaM2: 20000000,
    speedBandMinKmh: 8,
    speedBandMaxKmh: 50,
    overSpeedKmh: 70,
    usePace: false
  },
  walk: {
    sport: 'walk',
    label: '步行',
    closeThresholdM: 35,
    // 步行的圈通常很小（绕一个街区约 200–250 m）。低于 300 m 也允许成圈，
    // 面积下限同步降低，否则「明明走回来了却判未闭合」。
    minPerimeterM: 150,
    minAreaM2: 500,
    maxAreaM2: 1000000,
    speedBandMinKmh: 2,
    speedBandMaxKmh: 8,
    overSpeedKmh: 12,
    usePace: true
  }
};

for (const cfg of Object.values(SPORT_CONFIG)) {
  // 成环最短路径 = 最短周长的 80%，且不低于 150 m。
  cfg.minLoopPathM = Math.max(150, cfg.minPerimeterM * 0.8);
}

/** 共用常量（PRD 7.1 共用常量表）。 */
export const TRACK_POLICY = Object.freeze({
  /** 定位精度上限：水平精度差于该值的点丢弃。 */
  MAX_ACCURACY_M: 40,
  /** 抽稀间距：与上一个保留点距离更近则不新增顶点。 */
  THINNING_M: 4,
  /** 运动中目标采样间隔。 */
  SAMPLE_INTERVAL_MS: 1000,
  /** 时间间隔超过该值切段。 */
  GAP_TIME_MS: 45000,
  /** 相邻保留点距离超过该值切段。 */
  GAP_DISTANCE_M: 80,
  /** 旧领地 95% 及以上落在新圈内则整块划转。 */
  WHOLE_TRANSFER_RATIO: 0.95,
  /** D8：原主被切后小于该值的数值尘埃删除；其余组件全部保留给原主。 */
  FRAGMENT_MIN_M2: 1,
  /** 自有领地边界相距在该值内则合并。 */
  MERGE_DISTANCE_M: 3,
  /** Douglas-Peucker 简化容差。 */
  SIMPLIFY_TOLERANCE_M: 5,
  /** 简化后单环最大顶点数。 */
  SIMPLIFY_MAX_POINTS: 400,
  /**
   * 闭合候选环先按该容差简化，再处理自交。
   * GPS 抖动会让一条正常的环频繁自交，不先简化会被拆成一堆碎片，
   * 每个碎片都达不到周长/面积下限，最后被判成「未闭合」。
   */
  CLOSURE_SIMPLIFY_M: 6,
  /** 简化后碎片环的周长下限：只为丢掉针尖状噪声，真实的小圈不能被它拦掉。 */
  MIN_RING_PERIMETER_M: 40,
  /** 最短运动时长。 */
  MIN_DURATION_S: 60,
  /** 单次最长时间。 */
  MAX_DURATION_S: 8 * 3600,
  /** 单次点数上限。 */
  MAX_POINTS: 20000,
  /** PRD 2.0：单次闭合候选环最多 64 个，避免超长轨迹拖垮结算。 */
  MAX_CLOSURE_CANDIDATES: 64,
  /** 设备时间偏差上限。 */
  DEVICE_TIME_SKEW_MS: 5 * 60 * 1000,
  /** 移动点判定下限（m/s），即 0.5 km/h。 */
  MOVING_SPEED_MS: 0.5 / 3.6,
  /** 静止自动暂停时长（跑步、步行）。 */
  AUTO_PAUSE_MS: 90000,
  /** 速度带外移动点占比上限。 */
  OUT_OF_BAND_RATIO: 0.2,
  /** 超速污染持续时长。 */
  OVER_SPEED_WINDOW_MS: 10000,
  /** 地图缩放级别低于该值时只返回大面积领地。 */
  SIMPLIFY_ZOOM: 12,
  /** 低缩放级别只返回面积不小于该值的领地。 */
  SIMPLIFY_MIN_AREA_M2: 50000,
  /** 低缩放级别返回几何的简化容差。 */
  LIST_SIMPLIFY_TOLERANCE_M: 18,
  /** 单次视野最多返回的领地数。 */
  MAX_TERRITORIES: 300,
  /** D10：领地改名冷却 7 天。 */
  TERRITORY_RENAME_COOLDOWN_MS: 7 * 24 * 60 * 60 * 1000,
  /** 上传批量：点数。 */
  UPLOAD_BATCH_POINTS: 20,
  /** 上传批量：时间。 */
  UPLOAD_BATCH_MS: 10000,
  /** 面积 / 相交计算的数值清理下限：小于该值的组件视为不存在。 */
  GEOMETRY_EPSILON_M2: 0.5,
  /**
   * 服务端一场「进行中」的会话超过这个时长还没结束，就按放弃处理。
   *
   * 触发场景是用户杀进程 / 手机没电：服务端那边永远留着 status=active 的会话，
   * 之后每次 POST /sessions 都会 409，结算永远停在「正在确认领地」。
   * 2 小时远长于正常单次运动，又短到用户第二天就能恢复。
   */
  STALE_ACTIVE_MS: 2 * 60 * 60 * 1000
});

export const RESULTS = Object.freeze({
  PENDING: 'pending',
  GRANTED: 'granted',
  OPEN: 'open',
  TOO_SHORT: 'too_short',
  SPEED: 'speed',
  TOO_BIG: 'too_big',
  TOO_SMALL: 'too_small',
  REJECTED: 'rejected'
});

export const LEDGER_EVENTS = Object.freeze([
  'gain',
  'partial_lost',
  'whole_lost',
  'merge',
  'abandon'
]);

export function isSport(value) {
  return typeof value === 'string' && SPORTS.includes(value);
}

export function sportConfig(sport) {
  const cfg = SPORT_CONFIG[sport];
  if (!cfg) {
    throw new Error(`unknown sport: ${sport}`);
  }
  return cfg;
}

export function sportLabel(sport) {
  return SPORT_LABELS[sport] ?? sport;
}

/** 未发放原因的中文短句（PRD 7.4 / UX 5.5）。 */
export function rejectReason(result, sport) {
  const label = sportLabel(sport);
  switch (result) {
    case RESULTS.TOO_SHORT:
      return '时长不足 60 秒';
    case RESULTS.OPEN:
      return '未闭合，没有圈出有效区域';
    case RESULTS.SPEED:
      return `速度不符合${label}`;
    case RESULTS.TOO_BIG:
      return `单次${label}面积超出上限`;
    case RESULTS.TOO_SMALL:
      return '圈住的范围还不到最小面积';
    case RESULTS.REJECTED:
      return '点列无效，服务端拒绝结算';
    default:
      return null;
  }
}
