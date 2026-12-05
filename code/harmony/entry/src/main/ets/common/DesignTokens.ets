// GENERATED FILE. DO NOT EDIT.
// Source: design/tokens/2.2.json
// Regenerate: node scripts/gen-design-tokens.mjs
// 2.2 精工：字阶、间距、圆角、阴影、动效、图标与布局 token。

export class TypeSpec {
  size: number = 16;
  lineHeight: number = 26;
  weight: number = 400;
  tracking: number = 0;

  constructor(size: number, lineHeight: number, weight: number, tracking: number) {
    this.size = size;
    this.lineHeight = lineHeight;
    this.weight = weight;
    this.tracking = tracking;
  }
}

export class TypeScale {
  static readonly DISPLAY: TypeSpec = new TypeSpec(40, 48, 600, -0.4);
  static readonly H1: TypeSpec = new TypeSpec(28, 36, 600, -0.2);
  static readonly H2: TypeSpec = new TypeSpec(22, 30, 600, -0.1);
  static readonly H3: TypeSpec = new TypeSpec(18, 26, 600, 0);
  static readonly BODY: TypeSpec = new TypeSpec(16, 26, 400, 0);
  static readonly BODY_SMALL: TypeSpec = new TypeSpec(14, 22, 400, 0);
  static readonly CAPTION: TypeSpec = new TypeSpec(12, 18, 500, 0.1);
  static readonly MICRO: TypeSpec = new TypeSpec(11, 16, 500, 0.2);

  static of(role: string): TypeSpec {
    if (role === 'display') {
      return TypeScale.DISPLAY;
    }
    if (role === 'h1') {
      return TypeScale.H1;
    }
    if (role === 'h2') {
      return TypeScale.H2;
    }
    if (role === 'h3') {
      return TypeScale.H3;
    }
    if (role === 'body') {
      return TypeScale.BODY;
    }
    if (role === 'bodySmall') {
      return TypeScale.BODY_SMALL;
    }
    if (role === 'caption') {
      return TypeScale.CAPTION;
    }
    if (role === 'micro') {
      return TypeScale.MICRO;
    }
    return TypeScale.BODY;
  }
}

export class Space22 {
  static readonly NONE: number = 0;
  static readonly XXS: number = 2;
  static readonly XS: number = 4;
  static readonly S: number = 8;
  static readonly M: number = 12;
  static readonly L: number = 16;
  static readonly XL: number = 20;
  static readonly XXL: number = 24;
  static readonly XXXL: number = 32;
  static readonly HUGE: number = 40;
  static readonly GIANT: number = 48;
}

export class Layout22 {
  static readonly PAGE_MARGIN: number = 20;
  static readonly CARD_PADDING: number = 20;
  static readonly SECTION_GAP: number = 32;
  static readonly ROW_HEIGHT: number = 72;
  static readonly ROW_HEIGHT_TWO_LINE: number = 88;
  static readonly BUTTON_HEIGHT: number = 52;
  static readonly BOTTOM_NAV_HEIGHT: number = 64;
  static readonly START_BUTTON: number = 64;
  static readonly SHEET_HALF: number = 0.45;
  static readonly SHEET_EXPANDED: number = 0.88;
  static readonly TOUCH_MIN: number = 44;
  static readonly CONTENT_MAX_WIDTH: number = 560;
}

export class Radius22 {
  static readonly XS: number = 4;
  static readonly S: number = 8;
  static readonly M: number = 12;
  static readonly L: number = 20;
  static readonly XL: number = 24;
  static readonly XXL: number = 28;
  static readonly PILL: number = 999;
}

export class Elevation22 {
  static readonly E0_Y: number = 0;
  static readonly E0_BLUR: number = 0;
  static readonly E0_ALPHA: number = 0;
  static readonly E1_Y: number = 2;
  static readonly E1_BLUR: number = 8;
  static readonly E1_ALPHA: number = 0.06;
  static readonly E2_Y: number = 8;
  static readonly E2_BLUR: number = 24;
  static readonly E2_ALPHA: number = 0.1;
  static readonly E3_Y: number = 12;
  static readonly E3_BLUR: number = 32;
  static readonly E3_ALPHA: number = 0.16;
}

export class Motion22 {
  static readonly INSTANT: number = 80;
  static readonly FAST: number = 120;
  static readonly BASE: number = 180;
  static readonly MEDIUM: number = 240;
  static readonly SLOW: number = 320;
  static readonly SLOWER: number = 480;

  static readonly PRESS_RESPONSE: number = 0.32;
  static readonly PRESS_DAMPING: number = 0.72;
  static readonly PRESS_SCALE: number = 0.96;
  static readonly TOGGLE_RESPONSE: number = 0.28;
  static readonly TOGGLE_DAMPING: number = 0.62;
  static readonly TOGGLE_STRETCH: number = 1.18;
  static readonly TOGGLE_SQUEEZE: number = 0.92;
  static readonly GENTLE_RESPONSE: number = 0.4;
  static readonly GENTLE_DAMPING: number = 0.8;
  static readonly STAGGER: number = 24;
  static readonly EXIT_RATIO: number = 0.7;
  static readonly MAX_CONCURRENT: number = 2;
}

export class Icon22 {
  static readonly GRID: number = 24;
  static readonly STROKE: number = 1.75;
}
