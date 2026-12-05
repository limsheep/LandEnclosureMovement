import curves from '@ohos.curves';
import { Palette, ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

/**
 * 主按钮：2.1 起 52vp 高、26 圆角；按下回弹、主题化表面。
 * 旧调用方仍可传 fillColor/textColor；不传时跟随主题。
 */
@Component
export struct PrimaryButton {
  @Prop label: string = '';
  @Prop isEnabled: boolean = true;
  @Prop fillColor: string = '';
  @Prop textColor: string = '';
  @Prop outlined: boolean = false;
  onTap: () => void = () => {
  };

  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State private pressScale: number = 1.0;

  private tokens(): ThemeTokens {
    // 读取 @StorageLink，确保主题切换时组件重建。
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private fill(t: ThemeTokens): string {
    if (this.fillColor.length > 0) {
      if (this.fillColor === Palette.INK) {
        return t.text;
      }
      if (this.fillColor === Palette.PAPER) {
        return t.surfaceRaised;
      }
      return this.fillColor;
    }
    return this.outlined ? '#00000000' : t.text;
  }

  private labelColor(t: ThemeTokens): string {
    if (this.textColor.length > 0) {
      if (this.textColor === Palette.WHITE) {
        return t.surfaceRaised;
      }
      if (this.textColor === Palette.INK) {
        return t.text;
      }
      return this.textColor;
    }
    return this.outlined ? t.text : (this.fillColor.length > 0 ? Palette.WHITE : t.surfaceRaised);
  }

  private pressDown(): void {
    animateTo({ duration: 80, curve: Curve.EaseOut }, () => {
      this.pressScale = 0.96;
    });
  }

  private pressUp(): void {
    animateTo({ duration: 280, curve: curves.springMotion(0.28, 0.62) }, () => {
      this.pressScale = 1.0;
    });
  }

  build() {
    Button(this.label)
      .type(ButtonType.Normal)
      .fontSize(16)
      .fontWeight(FontWeight.Medium)
      .fontColor(this.labelColor(this.tokens()))
      .backgroundColor(this.fill(this.tokens()))
      .borderWidth(this.outlined ? 1 : 0)
      .borderColor(this.tokens().line)
      .height(this.tokens().buttonHeight)
      .width('100%')
      .borderRadius(this.tokens().buttonRadius)
      .shadow({
        radius: this.tokens().isGlass() || this.tokens().isClay() ? this.tokens().shadowRadius : 0,
        color: this.tokens().shadowColor,
        offsetX: 0,
        offsetY: this.tokens().shadowOffsetY
      })
      .scale({ x: this.pressScale, y: this.pressScale })
      .enabled(this.isEnabled)
      .opacity(this.isEnabled ? 1 : 0.4)
      .onTouch((event: TouchEvent) => {
        if (!this.isEnabled) {
          return;
        }
        if (event.type === TouchType.Down) {
          this.pressDown();
        } else if (event.type === TouchType.Up || event.type === TouchType.Cancel) {
          this.pressUp();
        }
      })
      .onClick(() => {
        if (this.isEnabled) {
          this.onTap();
        }
      })
  }
}
