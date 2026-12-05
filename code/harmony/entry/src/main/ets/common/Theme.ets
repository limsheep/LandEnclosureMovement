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

  static hexToRgb(hex: string): number[] {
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

  static pad2(text: string): string {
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
  static readonly PRIMARY_BUTTON_HEIGHT: number = 52;
  static readonly PRIMARY_BUTTON_RADIUS: number = 26;
  static readonly START_BUTTON: number = 64;
  static readonly TOUCH_MIN: number = 44;
  static readonly SHEET_RADIUS: number = 28;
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

/** 2.1 三主题 ID。UI 只引用语义 token，不直接引用原始色值。 */
export class Themes {
  static readonly SYSTEM: string = 'system';
  static readonly GLASS: string = 'liquid_glass';
  static readonly CLAY: string = 'clay';
}

/**
 * 一套主题的语义 token。
 * 纯数据、无 ArkUI 依赖，client-logic 测试可直接执行。
 */
export class ThemeTokens {
  id: string = Themes.GLASS;
  name: string = '液态玻璃';
  dark: boolean = false;

  canvas: string = '#EDF2EE';
  surface: string = '#F7FAF8';
  surfaceRaised: string = '#FFFFFF';
  surfaceSunken: string = '#E3EBE6';
  overlay: string = '#FFFFFF';

  text: string = '#102018';
  textSecondary: string = '#4A5A52';
  textTertiary: string = '#6F7F77';
  line: string = '#D8E0DB';

  accent: string = '#8F6A24';
  accentText: string = '#6E4F1C';
  danger: string = '#8E2A22';

  run: string = '#C84532';
  ride: string = '#24725F';
  walk: string = '#B47C24';
  onRun: string = '#FFFFFF';
  onRide: string = '#FFFFFF';
  onWalk: string = '#102018';

  /** 玻璃表面（#AARRGGBB），非玻璃主题等于 surface。 */
  glassThin: string = '#8CFFFFFF';
  glassRegular: string = '#A3FFFFFF';
  glassThick: string = '#BDFFFFFF';
  glassBorder: string = '#B3FFFFFF';
  glassHighlight: string = '#73FFFFFF';
  glassShadow: string = '#1F102018';

  shadowColor: string = '#1F102018';
  shadowRadius: number = 24;
  shadowOffsetY: number = 8;

  cardRadius: number = 20;
  sheetRadius: number = 32;
  buttonHeight: number = 52;
  buttonRadius: number = 26;
  iconStroke: number = 1.5;
  /** system | glass | clay */
  material: string = 'glass';
  /** 动效倍率与过冲，供组件读取。 */
  motionScale: number = 1.0;
  overshoot: number = 0.018;

  isGlass(): boolean {
    return this.material === 'glass';
  }

  isClay(): boolean {
    return this.material === 'clay';
  }

  layer(sport: Sport): string {
    if (sport === Sport.Ride) {
      return this.ride;
    }
    if (sport === Sport.Walk) {
      return this.walk;
    }
    return this.run;
  }

  onLayer(sport: Sport): string {
    if (sport === Sport.Ride) {
      return this.onRide;
    }
    if (sport === Sport.Walk) {
      return this.onWalk;
    }
    return this.onRun;
  }

  static rgba(hex: string, alpha: number): string {
    const rgb = Palette.hexToRgb(hex);
    const a = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    return '#' + Palette.pad2(a.toString(16)) + Palette.pad2(rgb[0].toString(16)) +
      Palette.pad2(rgb[1].toString(16)) + Palette.pad2(rgb[2].toString(16));
  }
}

/** 三主题 × 明暗的 token 库。 */
export class ThemeLibrary {
  static get(id: string, dark: boolean): ThemeTokens {
    if (id === Themes.SYSTEM) {
      return dark ? ThemeLibrary.systemDark() : ThemeLibrary.systemLight();
    }
    if (id === Themes.CLAY) {
      return dark ? ThemeLibrary.clayDark() : ThemeLibrary.clayLight();
    }
    return dark ? ThemeLibrary.glassDark() : ThemeLibrary.glassLight();
  }

  private static base(id: string, name: string, dark: boolean, material: string): ThemeTokens {
    const t = new ThemeTokens();
    t.id = id;
    t.name = name;
    t.dark = dark;
    t.material = material;
    if (material === 'clay') {
      t.motionScale = 1.1;
      t.overshoot = 0.025;
      t.cardRadius = 24;
      t.sheetRadius = 32;
      t.buttonRadius = 26;
      t.iconStroke = 2.0;
    } else if (material === 'system') {
      t.motionScale = 0.9;
      t.overshoot = 0.008;
      t.cardRadius = 16;
      t.sheetRadius = 28;
      t.buttonRadius = 26;
      t.iconStroke = 1.75;
    }
    return t;
  }

  private static glassLight(): ThemeTokens {
    const t = ThemeLibrary.base(Themes.GLASS, '液态玻璃', false, 'glass');
    t.canvas = '#EDF2EE';
    t.surface = '#F7FAF8';
    t.surfaceRaised = '#FFFFFF';
    t.surfaceSunken = '#E3EBE6';
    t.overlay = ThemeTokens.rgba('#FFFFFF', 0.74);
    t.text = '#102018';
    t.textSecondary = '#4A5A52';
    t.textTertiary = '#6F7F77';
    t.line = 'rgba(16,32,24,0.12)';
    t.accent = '#8F6A24';
    t.accentText = '#6E4F1C';
    t.danger = '#8E2A22';
    t.run = '#C84532';
    t.ride = '#24725F';
    t.walk = '#B47C24';
    t.onRun = '#FFFFFF';
    t.onRide = '#FFFFFF';
    t.onWalk = '#102018';
    t.glassThin = ThemeTokens.rgba('#FFFFFF', 0.52);
    t.glassRegular = ThemeTokens.rgba('#FFFFFF', 0.64);
    t.glassThick = ThemeTokens.rgba('#FFFFFF', 0.74);
    t.glassBorder = 'rgba(255,255,255,0.70)';
    t.glassHighlight = 'rgba(255,255,255,0.45)';
    t.glassShadow = '#1F102018';
    t.shadowColor = '#1F102018';
    t.shadowRadius = 24;
    t.shadowOffsetY = 8;
    return t;
  }

  private static glassDark(): ThemeTokens {
    const t = ThemeLibrary.base(Themes.GLASS, '液态玻璃', true, 'glass');
    t.canvas = '#0B1210';
    t.surface = '#161E1A';
    t.surfaceRaised = '#1C2621';
    t.surfaceSunken = '#0F1814';
    t.overlay = ThemeTokens.rgba('#161E1A', 0.78);
    t.text = '#F2F6F2';
    t.textSecondary = '#B2BDB6';
    t.textTertiary = '#7F8C84';
    t.line = 'rgba(255,255,255,0.16)';
    t.accent = '#D8B26A';
    t.accentText = '#E4C27E';
    t.danger = '#E88274';
    t.run = '#E0604C';
    t.ride = '#3E9A80';
    t.walk = '#D6A044';
    t.onRun = '#0B1210';
    t.onRide = '#0B1210';
    t.onWalk = '#0B1210';
    t.glassThin = ThemeTokens.rgba('#161E1A', 0.52);
    t.glassRegular = ThemeTokens.rgba('#161E1A', 0.64);
    t.glassThick = ThemeTokens.rgba('#161E1A', 0.74);
    t.glassBorder = 'rgba(255,255,255,0.28)';
    t.glassHighlight = 'rgba(255,255,255,0.18)';
    t.glassShadow = '#73000000';
    t.shadowColor = '#73000000';
    t.shadowRadius = 32;
    t.shadowOffsetY = 12;
    return t;
  }

  private static systemLight(): ThemeTokens {
    const t = ThemeLibrary.base(Themes.SYSTEM, '默认系统', false, 'system');
    t.canvas = '#F5F1E8';
    t.surface = '#FBF8F1';
    t.surfaceRaised = '#FFFDF8';
    t.surfaceSunken = '#EBE4D6';
    t.overlay = '#FBF8F1';
    t.text = '#161D19';
    t.textSecondary = '#5C675F';
    t.textTertiary = '#7C857D';
    t.line = '#DCD4C6';
    t.accent = '#A67C2E';
    t.accentText = '#7C5F2A';
    t.danger = '#9E2B22';
    t.run = '#C4402F';
    t.ride = '#1F6F5C';
    t.walk = '#B07A22';
    t.onRun = '#FFFFFF';
    t.onRide = '#FFFFFF';
    t.onWalk = '#161D19';
    t.glassThin = '#FBF8F1';
    t.glassRegular = '#FBF8F1';
    t.glassThick = '#FBF8F1';
    t.glassBorder = '#DCD4C6';
    t.glassHighlight = '#FFFFFF';
    t.glassShadow = '#1F161D19';
    t.shadowColor = '#1F161D19';
    t.shadowRadius = 16;
    t.shadowOffsetY = 4;
    return t;
  }

  private static systemDark(): ThemeTokens {
    const t = ThemeLibrary.base(Themes.SYSTEM, '默认系统', true, 'system');
    t.canvas = '#0F1512';
    t.surface = '#1A221D';
    t.surfaceRaised = '#202A24';
    t.surfaceSunken = '#151C18';
    t.overlay = '#1A221D';
    t.text = '#F3EEE3';
    t.textSecondary = '#A8B2AA';
    t.textTertiary = '#76827A';
    t.line = '#2C352F';
    t.accent = '#D0A75C';
    t.accentText = '#D0A75C';
    t.danger = '#D96A5A';
    t.run = '#E0604C';
    t.ride = '#3E9A80';
    t.walk = '#D6A044';
    t.onRun = '#0F1512';
    t.onRide = '#0F1512';
    t.onWalk = '#0F1512';
    t.glassThin = '#1A221D';
    t.glassRegular = '#1A221D';
    t.glassThick = '#1A221D';
    t.glassBorder = '#2C352F';
    t.glassHighlight = '#2C352F';
    t.glassShadow = '#66000000';
    t.shadowColor = '#66000000';
    t.shadowRadius = 24;
    t.shadowOffsetY = 8;
    return t;
  }

  private static clayLight(): ThemeTokens {
    const t = ThemeLibrary.base(Themes.CLAY, '黏土拟态', false, 'clay');
    t.canvas = '#EFE7DC';
    t.surface = '#F7EFE3';
    t.surfaceRaised = '#FBF5EB';
    t.surfaceSunken = '#E4D8C8';
    t.overlay = '#FBF5EB';
    t.text = '#2A241E';
    t.textSecondary = '#6B5F52';
    t.textTertiary = '#8C7E6E';
    t.line = 'rgba(120,94,66,0.14)';
    t.accent = '#A97C33';
    t.accentText = '#7C5A22';
    t.danger = '#8A2E24';
    t.run = '#B9523F';
    t.ride = '#2F6F5E';
    t.walk = '#B47C24';
    t.onRun = '#FFFFFF';
    t.onRide = '#FFFFFF';
    t.onWalk = '#0F1512';
    t.glassThin = '#F7EFE3';
    t.glassRegular = '#F7EFE3';
    t.glassThick = '#FBF5EB';
    t.glassBorder = 'rgba(120,94,66,0.14)';
    t.glassHighlight = '#A6FFFFFF';
    t.glassShadow = '#24120908';
    t.shadowColor = '#24120908';
    t.shadowRadius = 20;
    t.shadowOffsetY = 10;
    return t;
  }

  private static clayDark(): ThemeTokens {
    const t = ThemeLibrary.base(Themes.CLAY, '黏土拟态', true, 'clay');
    t.canvas = '#1C1713';
    t.surface = '#26201A';
    t.surfaceRaised = '#2E2720';
    t.surfaceSunken = '#211B16';
    t.overlay = '#2E2720';
    t.text = '#F4EBDD';
    t.textSecondary = '#B9AA98';
    t.textTertiary = '#8E7F6E';
    t.line = 'rgba(255,255,255,0.08)';
    t.accent = '#D6A75E';
    t.accentText = '#E2BC7A';
    t.danger = '#E08A7A';
    t.run = '#D97A66';
    t.ride = '#4F8F7C';
    t.walk = '#C99A4A';
    t.onRun = '#16100C';
    t.onRide = '#16100C';
    t.onWalk = '#16100C';
    t.glassThin = '#26201A';
    t.glassRegular = '#26201A';
    t.glassThick = '#2E2720';
    t.glassBorder = 'rgba(255,255,255,0.08)';
    t.glassHighlight = '#14FFFFFF';
    t.glassShadow = '#73000000';
    t.shadowColor = '#73000000';
    t.shadowRadius = 24;
    t.shadowOffsetY = 12;
    return t;
  }
}
