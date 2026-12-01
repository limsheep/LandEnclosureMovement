import { Sport, TerritoryResult } from './Types';

/** 数字与文案格式化，规则见 UX 3.3 与第 8 节。 */
export class Format {
  /** 面积：小于 10,000 m² 用整数平方米，否则用平方千米保留两位。 */
  static area(areaM2: number): string {
    const value = Math.max(0, Math.round(areaM2));
    if (value < 10000) {
      return Format.thousands(value) + ' m²';
    }
    return (value / 1000000).toFixed(2) + ' km²';
  }

  /** 带正负号的面积，结算页用。 */
  static signedArea(areaM2: number): string {
    const value = Math.round(areaM2);
    const sign = value > 0 ? '+' : (value < 0 ? '-' : '');
    return sign + Format.area(Math.abs(value));
  }

  /** 距离：不足 1 km 显示米，否则千米两位。 */
  static distance(distanceM: number): string {
    if (distanceM < 1000) {
      return Math.round(distanceM) + ' m';
    }
    return (distanceM / 1000).toFixed(2) + ' km';
  }

  /** 运动中大计时：HH:MM:SS。 */
  static clock(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return Format.pad2(h) + ':' + Format.pad2(m) + ':' + Format.pad2(s);
  }

  /** 列表里的时长：不足一小时 MM:SS，否则 H:MM:SS。 */
  static durationShort(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) {
      return h + ':' + Format.pad2(m) + ':' + Format.pad2(s);
    }
    return Format.pad2(m) + ':' + Format.pad2(s);
  }

  /** 配速：分'秒"/km。数据无效时给出占位。 */
  static pace(paceSecPerKm: number | null): string {
    if (paceSecPerKm === null || !isFinite(paceSecPerKm) || paceSecPerKm <= 0 || paceSecPerKm > 35999) {
      return "--'--\"/km";
    }
    const total = Math.round(paceSecPerKm);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m + "'" + Format.pad2(s) + '"/km';
  }

  /** 骑行速度：km/h 保留一位。 */
  static speed(kmh: number | null): string {
    if (kmh === null || !isFinite(kmh) || kmh < 0) {
      return '0.0 km/h';
    }
    return kmh.toFixed(1) + ' km/h';
  }

  /** 由距离与移动时长算配速，跑步 / 步行。 */
  static paceFrom(distanceM: number, movingDurationS: number): string {
    if (distanceM < 1 || movingDurationS <= 0) {
      return "--'--\"/km";
    }
    return Format.pace(movingDurationS / (distanceM / 1000));
  }

  /** 由距离与移动时长算速度，骑行。 */
  static speedFrom(distanceM: number, movingDurationS: number): string {
    if (movingDurationS <= 0) {
      return '0.0 km/h';
    }
    return Format.speed((distanceM / 1000) / (movingDurationS / 3600));
  }

  /** 记录列表时间：今天 21:06 / 昨天 21:06 / 12-01 21:06 / 2025-12-01。 */
  static recordTime(iso: string): string {
    const ms = Date.parse(iso);
    if (!isFinite(ms) || ms <= 0) {
      return '';
    }
    const date = new Date(ms);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const hm = Format.pad2(date.getHours()) + ':' + Format.pad2(date.getMinutes());
    if (ms >= startOfToday) {
      return '今天 ' + hm;
    }
    if (ms >= startOfToday - 86400000) {
      return '昨天 ' + hm;
    }
    if (date.getFullYear() === now.getFullYear()) {
      return Format.pad2(date.getMonth() + 1) + '-' + Format.pad2(date.getDate()) + ' ' + hm;
    }
    return date.getFullYear() + '-' + Format.pad2(date.getMonth() + 1) + '-' + Format.pad2(date.getDate()) +
      ' ' + hm;
  }

  /** 领地“自 … 起”：2026年12月2日。 */
  static chineseDate(iso: string): string {
    const ms = Date.parse(iso);
    if (!isFinite(ms) || ms <= 0) {
      return '';
    }
    const date = new Date(ms);
    return date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日';
  }

  /** 未发放原因短句，列表第三行用（UX 5.7）。 */
  static resultShort(result: TerritoryResult): string {
    switch (result) {
      case TerritoryResult.Open:
        return '未闭合';
      case TerritoryResult.Speed:
        return '速度不符';
      case TerritoryResult.TooBig:
        return '超出上限';
      case TerritoryResult.TooSmall:
        return '面积不足';
      case TerritoryResult.TooShort:
        return '时间太短';
      case TerritoryResult.Rejected:
        return '轨迹无效';
      case TerritoryResult.Pending:
        return '领地待确认';
      case TerritoryResult.Offline:
        return '领地待确认';
      default:
        return '';
    }
  }

  /** 层名。标题统一用「跑步」「骑行」「步行」。 */
  static sportName(sport: Sport): string {
    if (sport === Sport.Ride) {
      return '骑行';
    }
    if (sport === Sport.Walk) {
      return '步行';
    }
    return '跑步';
  }

  /** 开始按钮旁白 / 标题用：开始跑步。 */
  static startLabel(sport: Sport): string {
    return '开始' + Format.sportName(sport);
  }

  /** 单次上限的中文表达，用于“超出上限”的辅助文案。 */
  static maxAreaLabel(maxAreaM2: number): string {
    if (maxAreaM2 >= 1000000) {
      return (maxAreaM2 / 1000000).toFixed(0) + ' km²';
    }
    return Format.thousands(maxAreaM2) + ' m²';
  }

  static thousands(value: number): string {
    const text = String(Math.abs(Math.round(value)));
    let out = '';
    let count = 0;
    for (let i = text.length - 1; i >= 0; i--) {
      out = text.charAt(i) + out;
      count++;
      if (count % 3 === 0 && i > 0) {
        out = ',' + out;
      }
    }
    return value < 0 ? '-' + out : out;
  }

  static pad2(value: number): string {
    return value < 10 ? '0' + value : String(value);
  }
}
