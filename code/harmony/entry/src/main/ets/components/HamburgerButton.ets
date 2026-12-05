import { ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

/** 2.1 汉堡菜单变形：三条线顺势变成叉号。 */
@Component
export struct HamburgerButton {
  @Prop @Watch('onOpenChanged') open: boolean = false;
  onToggle: () => void = () => {
  };

  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State private topY: number = -7;
  @State private bottomY: number = 7;
  @State private topAngle: number = 0;
  @State private bottomAngle: number = 0;
  @State private middleOpacity: number = 1;

  aboutToAppear(): void {
    this.apply(this.open, false);
  }

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private onOpenChanged(): void {
    this.apply(this.open, true);
  }

  private apply(open: boolean, animated: boolean): void {
    const run = (): void => {
      this.topY = open ? 0 : -7;
      this.bottomY = open ? 0 : 7;
      this.topAngle = open ? 45 : 0;
      this.bottomAngle = open ? -45 : 0;
      this.middleOpacity = open ? 0 : 1;
    };
    if (!animated || ThemeService.reduceMotion()) {
      run();
      return;
    }
    animateTo({ duration: 280, curve: Curve.EaseInOut }, run);
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      Row()
        .width(18)
        .height(2)
        .borderRadius(1)
        .backgroundColor(this.tokens().text)
        .translate({ y: this.topY })
        .rotate({ angle: this.topAngle })
      Row()
        .width(18)
        .height(2)
        .borderRadius(1)
        .backgroundColor(this.tokens().text)
        .opacity(this.middleOpacity)
      Row()
        .width(18)
        .height(2)
        .borderRadius(1)
        .backgroundColor(this.tokens().text)
        .translate({ y: this.bottomY })
        .rotate({ angle: this.bottomAngle })
    }
    .width(44)
    .height(44)
    .borderRadius(22)
    .backgroundColor(this.tokens().isGlass() ? this.tokens().glassRegular : (this.tokens().isClay() ? this.tokens().surface : '#00000000'))
    .borderWidth(this.tokens().isGlass() ? 1 : 0)
    .borderColor(this.tokens().glassBorder)
    .accessibilityText(this.open ? '关闭地图工具' : '打开地图工具')
    .onClick(() => {
      this.onToggle();
    })
  }
}
