import { ThemeService } from '../services/ThemeService';
import { Nav } from '../services/Nav';
import { AppIcon } from './AppIcon';

/** 2.2 统一返回：24 图标 + 44 触控区，禁止页面再用 '‹' 字符。 */
@Component
export struct BackButton {
  @Prop color: string = '';
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;

  private tint(): string {
    if (this.color.length > 0) {
      return this.color;
    }
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t.text;
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      AppIcon({ name: 'back', iconSize: 24, color: this.tint() })
    }
    .width(44)
    .height(44)
    .accessibilityText('返回')
    .onClick(() => {
      Nav.pop();
    })
  }
}
