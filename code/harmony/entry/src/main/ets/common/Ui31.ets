import { ThemeService } from '../services/ThemeService';

/**
 * 3.1「极简白 · 图纸精度」的页面级设计令牌。
 *
 * 只给已经按 3.1 稿重做的页面用（地图、我的）。等其余页面跟进后，
 * 这一层会并进 Theme.ets 的 ThemeTokens，届时删除本文件即可。
 */
export class Ui31 {
  static dark(): boolean {
    return ThemeService.tokens().dark;
  }

  /** 纸底：浅色暖白，深色墨绿近黑 */
  static paper(): string {
    return Ui31.dark() ? '#0F1412' : '#F7F6F2';
  }

  /** 卡片表面 */
  static surface(): string {
    return Ui31.dark() ? '#161D1A' : '#FFFFFF';
  }

  /** 次级表面：分段底槽、按下的行 */
  static sunken(): string {
    return Ui31.dark() ? '#1F2823' : '#F1EFE9';
  }

  static text(): string {
    return Ui31.dark() ? '#ECEFEA' : '#17181A';
  }

  static muted(): string {
    return Ui31.dark() ? '#9AA39C' : '#63666B';
  }

  /** 发丝线：浅色是墨的 10%，深色是白的 9% */
  static hairline(): string {
    return Ui31.dark() ? '#17FFFFFF' : 'rgba(23,24,26,0.10)';
  }

  /** 领地墨绿：面积数字与边界 */
  static ink(): string {
    return Ui31.dark() ? '#8FBFA9' : '#1E2E29';
  }

  /** 领地淡染（地图填充、头像底） */
  static inkSoft(): string {
    return Ui31.dark() ? '#1F8FBFA9' : '#141E2E29';
  }

  /** 朱砂：全站唯一主操作 */
  static primary(): string {
    return Ui31.dark() ? '#E4604C' : '#B9362A';
  }

  /** 深色胶囊上的文字。 */
  static onInk(): string {
    return Ui31.dark() ? '#0F1412' : '#FFFFFF';
  }

  static onPrimary(): string {
    return Ui31.dark() ? '#1B0D0A' : '#FFFFFF';
  }

  /** 分运动文字色（深色下提亮，保证 4.5:1） */
  static run(): string {
    return Ui31.dark() ? '#E4806F' : '#B9362A';
  }

  static ride(): string {
    return Ui31.dark() ? '#8CC0AC' : '#1E6B4F';
  }

  static walk(): string {
    return Ui31.dark() ? '#D6A863' : '#8A5F16';
  }

  /** 卡片阴影：浅色很淡，深色靠黑 */
  static cardShadow(): ShadowOptions {
    return Ui31.dark()
      ? { radius: 24, color: 'rgba(0,0,0,0.55)', offsetX: 0, offsetY: 10 }
      : { radius: 24, color: 'rgba(24,32,28,0.08)', offsetX: 0, offsetY: 8 };
  }

  static pillShadow(): ShadowOptions {
    return Ui31.dark()
      ? { radius: 12, color: 'rgba(0,0,0,0.45)', offsetX: 0, offsetY: 4 }
      : { radius: 12, color: 'rgba(24,32,28,0.10)', offsetX: 0, offsetY: 4 };
  }

  /** 卡片圆角与页边距 */
  static readonly RADIUS_CARD: number = 20;
  static readonly RADIUS_ROW: number = 14;
  static readonly PAGE: number = 16;
  static readonly ROW_HEIGHT: number = 56;

  // 3.1 的字号刻度（vp）。页面只用这些常量，不写死数字。
  static readonly T_MICRO: number = 11;
  static readonly T_CAPTION: number = 12;
  static readonly T_SMALL: number = 13;
  static readonly T_BODY_S: number = 14;
  static readonly T_BODY: number = 15;
  static readonly T_SUBTITLE: number = 18;
  static readonly T_TITLE: number = 20;
  static readonly T_DISPLAY: number = 22;
  static readonly T_HERO: number = 34;

  /** 小标签：字距拉开的注记 */
  static labelStyle(): LabelStyle {
    const style = new LabelStyle();
    style.size = 11;
    style.spacing = 2;
    style.weight = FontWeight.Medium;
    return style;
  }
}

/** 小标签的样式包，避免每处重复写字号与字距。 */
export class LabelStyle {
  size: number = 11;
  spacing: number = 2;
  weight: FontWeight = FontWeight.Medium;
}
