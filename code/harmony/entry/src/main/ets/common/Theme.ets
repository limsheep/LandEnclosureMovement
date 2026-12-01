import { Sport } from './Types';

/**
 * 视觉常量，对应 UX 第 3 节。
 * 界面颜色优先使用资源 $r('app.color.*')，以便深色模式自动切换；
 * 地图覆盖物必须用数字色值，用 Palette.argb() 生成。
 */
export class Palette {
  static readonly RUN: string = '#E23D2B';
  static readonly RIDE: string = '#1E8C4A';
  static readonly WALK: string = '#E09A12';
  static readonly DANGER: string = '#B42318';
  static readonly PENDING: string = '#8A6A2F';
  static readonly PAPER: string = '#F4F1EA';
  static readonly INK: string = '#17211B';
  static readonly INK_SECONDARY: string = '#5E6A62';
  static readonly LINE: string = '#E4DDD2';
  static readonly WHITE: string = '#FFFFFF';

  static layer(sport: Sport): string {
    if (sport === Sport.Ride) {
      return Palette.RIDE;
    }
    if (sport === Sport.Walk) {
      return Palette.WALK;
    }
    return Palette.RUN;
  }

  /** 层色上的文字：步行黄用墨色，其余用白色（UX 10 节对比度要求）。 */
  static onLayer(sport: Sport): string {
    return sport === Sport.Walk ? Palette.INK : Palette.WHITE;
  }

  /** '#RRGGBB' -> 0xAARRGGBB。 */
  static argb(hex: string, alpha: number): number {
    const rgb = Palette.hexToRgb(hex);
    const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    return ((a << 24) | (rgb[0] << 16) | (rgb[1] << 8) | rgb[2]) >>> 0;
  }

  /** '#RRGGBB' + 透明度 -> '#AARRGGBB'，供 ArkUI 颜色字符串使用。 */
  static rgba(hex: string, alpha: number): string {
    const rgb = Palette.hexToRgb(hex);
    const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    return '#' + Palette.pad2(a.toString(16)) + Palette.pad2(rgb[0].toString(16)) +
      Palette.pad2(rgb[1].toString(16)) + Palette.pad2(rgb[2].toString(16));
  }

  private static hexToRgb(hex: string): number[] {
    let value = hex;
    if (value.startsWith('#')) {
      value = value.substring(1);
    }
    if (value.length === 3) {
      value = value.substring(0, 1) + value.substring(0, 1) + value.substring(1, 2) +
        value.substring(1, 2) + value.substring(2, 3) + value.substring(2, 3);
    }
    const r = parseInt(value.substring(0, 2), 16);
    const g = parseInt(value.substring(2, 4), 16);
    const b = parseInt(value.substring(4, 6), 16);
    return [r, g, b];
  }

  private static pad2(text: string): string {
    return text.length >= 2 ? text : '0' + text;
  }
}

/** 间距使用 4、8、12、16、24 vp（UX 3.3）。 */
export class Space {
  static readonly XS: number = 4;
  static readonly S: number = 8;
  static readonly M: number = 12;
  static readonly L: number = 16;
  static readonly XL: number = 24;
  static readonly PAGE: number = 16;
}

export class FontSize {
  static readonly HERO: number = 32;
  static readonly TITLE: number = 20;
  static readonly BODY: number = 16;
  static readonly AUX: number = 13;
  static readonly LABEL: number = 12;
}

export class Metrics {
  static readonly PRIMARY_BUTTON_HEIGHT: number = 48;
  static readonly PRIMARY_BUTTON_RADIUS: number = 24;
  static readonly START_BUTTON: number = 64;
  static readonly TOUCH_MIN: number = 40;
  static readonly SHEET_RADIUS: number = 20;
  static readonly INFO_PANEL_HEIGHT: number = 196;
}

/** 地图上的领地绘制样式（UX 3.2）。 */
export class MapStyle {
  static ownFillAlpha(): number {
    return 0.32;
  }

  static ownStrokeAlpha(): number {
    return 1.0;
  }

  static otherFillAlpha(): number {
    return 0.16;
  }

  static otherStrokeAlpha(): number {
    return 0.7;
  }

  static pendingFillAlpha(): number {
    return 0.10;
  }

  static strokeWidthOwn(): number {
    return 3;
  }

  static strokeWidthOther(): number {
    return 1.5;
  }
}
