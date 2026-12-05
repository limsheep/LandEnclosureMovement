import { ConfigurationConstant } from '@kit.AbilityKit';
import { Sport } from '../common/Types';
import { ThemeLibrary, ThemeTokens, Themes } from '../common/Theme';
import { DeviceProfile } from './DeviceProfile';

/** 外观主题的展示信息。 */
export class ThemeOption {
  id: string = Themes.GLASS;
  name: string = '液态玻璃';
  desc: string = '光在表面流动，地图像放在玻璃匣里。';
  recommended: boolean = false;

  constructor(id: string, name: string, desc: string, recommended: boolean) {
    this.id = id;
    this.name = name;
    this.desc = desc;
    this.recommended = recommended;
  }
}

const THEME_KEY: string = 'appearance.theme';
const DARK_KEY: string = 'app.dark';
const TIER_KEY: string = 'app.renderTier';

/**
 * 主题运行时：只依赖 AppStorage，不直接依赖页面。
 * 页面用 @StorageLink('appearance.theme') / ('app.dark') 触发重建，
 * 再通过 tokens() 取当前主题的语义 token。
 */
export class ThemeService {
  static readonly options: ThemeOption[] = [
    new ThemeOption(Themes.SYSTEM, '默认系统', '纸与墨，最克制；跟随系统深浅色。', false),
    new ThemeOption(Themes.GLASS, '液态玻璃', '光在表面流动，地图像放在玻璃匣里。', true),
    new ThemeOption(Themes.CLAY, '黏土拟态', '柔和、厚实，像一块温热的陶土。', false)
  ];

  static init(): void {
    if (AppStorage.get<string>(THEME_KEY) === undefined) {
      AppStorage.setOrCreate<string>(THEME_KEY, Themes.GLASS);
    }
    if (AppStorage.get<boolean>('appearance.reduceTransparency') === undefined) {
      AppStorage.setOrCreate<boolean>('appearance.reduceTransparency', false);
    }
    if (AppStorage.get<boolean>('appearance.noticeSeen') === undefined) {
      AppStorage.setOrCreate<boolean>('appearance.noticeSeen', false);
    }
    if (AppStorage.get<boolean>('appearance.migrated') === undefined) {
      AppStorage.setOrCreate<boolean>('appearance.migrated', false);
    }
    if (AppStorage.get<number>('map.labelLimit') === undefined) {
      AppStorage.setOrCreate<number>('map.labelLimit', 12);
    }
    if (AppStorage.get<string>('appearance.motion') === undefined) {
      const reduced = AppStorage.get<boolean>('settings.reduceMotion') === true;
      AppStorage.setOrCreate<string>('appearance.motion', reduced ? 'on' : 'system');
    }
    if (AppStorage.get<boolean>('appearance.migrated') === false) {
      AppStorage.setOrCreate<boolean>('appearance.migrated', true);
    }
    if (AppStorage.get<string>(TIER_KEY) === undefined) {
      AppStorage.setOrCreate<string>(TIER_KEY, DeviceProfile.detectTier());
    }
  }

  static themeId(): string {
    const id = AppStorage.get<string>(THEME_KEY);
    return id === undefined || id.length === 0 ? Themes.GLASS : id;
  }

  static setTheme(id: string): void {
    if (id !== Themes.SYSTEM && id !== Themes.GLASS && id !== Themes.CLAY) {
      return;
    }
    AppStorage.setOrCreate<string>(THEME_KEY, id);
    AppStorage.setOrCreate<boolean>('appearance.noticeSeen', true);
  }

  static isDark(): boolean {
    return AppStorage.get<boolean>(DARK_KEY) === true;
  }

  static setDark(dark: boolean): void {
    AppStorage.setOrCreate<boolean>(DARK_KEY, dark);
  }

  /**
   * 校准台预览用：同时切换应用色彩模式，系统栏图标才会跟着反色。
   * 正式运行仍由系统深浅色驱动，不调用这里。
   */
  static setPreviewDark(dark: boolean): void {
    ThemeService.setDark(dark);
    try {
      getContext().getApplicationContext()
        .setColorMode(dark ? ConfigurationConstant.ColorMode.COLOR_MODE_DARK
          : ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT);
    } catch (err) {
      // 预览失败不影响页面内 token 切换
    }
  }

  static reduceMotion(): boolean {
    const mode = AppStorage.get<string>('appearance.motion');
    if (mode === 'on') {
      return true;
    }
    if (mode === 'off') {
      return false;
    }
    return AppStorage.get<boolean>('settings.reduceMotion') === true;
  }

  static reduceTransparency(): boolean {
    return AppStorage.get<boolean>('appearance.reduceTransparency') === true;
  }

  static tier(): string {
    const tier = AppStorage.get<string>(TIER_KEY);
    return tier === undefined || tier.length === 0 ? 'B' : tier;
  }

  static setTier(tier: string): void {
    if (tier !== 'A' && tier !== 'B' && tier !== 'C') {
      return;
    }
    AppStorage.setOrCreate<string>(TIER_KEY, tier);
  }

  /** 当前主题 token；运行时按降低透明度 / C 档做实体降级。 */
  static tokens(): ThemeTokens {
    const t = ThemeLibrary.get(ThemeService.themeId(), ThemeService.isDark());
    if (t.isGlass() && (ThemeService.reduceTransparency() || ThemeService.tier() === 'C')) {
      t.glassThin = t.surface;
      t.glassRegular = t.surfaceRaised;
      t.glassThick = t.overlay;
      t.glassBorder = t.line;
      t.glassHighlight = t.surfaceRaised;
      t.shadowRadius = 8;
      t.shadowOffsetY = 2;
    }
    return t;
  }

  static layer(sport: Sport): string {
    return ThemeService.tokens().layer(sport);
  }

  static onLayer(sport: Sport): string {
    return ThemeService.tokens().onLayer(sport);
  }

  static option(id: string): ThemeOption {
    for (const option of ThemeService.options) {
      if (option.id === id) {
        return option;
      }
    }
    return ThemeService.options[1];
  }

  static duration(ms: number): number {
    if (ThemeService.reduceMotion()) {
      return Math.min(ms, 120);
    }
    return Math.round(ms * ThemeService.tokens().motionScale);
  }

  static themeDescription(id: string): string {
    return ThemeService.option(id).desc;
  }

  static reset(): void {
    ThemeService.setTheme(Themes.GLASS);
    AppStorage.setOrCreate<boolean>('appearance.reduceTransparency', false);
    AppStorage.setOrCreate<string>('appearance.motion', 'system');
    AppStorage.setOrCreate<boolean>('settings.reduceMotion', false);
    AppStorage.setOrCreate<number>('map.labelLimit', 12);
  }
}
