import { ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

const CHECK_LENGTH: number = 44;

/** 2.1 绘制勾选：对勾沿路径一笔画出。 */
@Component
export struct DrawCheck {
  @Prop @Watch('onCheckedChanged') checked: boolean = false;
  @Prop boxSize: number = 20;
  @Prop color: string = '';
  @Prop strokeWidth: number = 2.5;

  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State private dashOffset: number = CHECK_LENGTH;

  aboutToAppear(): void {
    this.dashOffset = this.checked ? 0 : CHECK_LENGTH;
  }

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private strokeColor(): string {
    return this.color.length > 0 ? this.color : this.tokens().accent;
  }

  private onCheckedChanged(): void {
    if (this.checked) {
      animateTo({
        duration: ThemeService.reduceMotion() ? 120 : 260,
        delay: ThemeService.reduceMotion() ? 0 : 40,
        curve: Curve.EaseOut
      }, () => {
        this.dashOffset = 0;
      });
    } else {
      animateTo({ duration: 160, curve: Curve.EaseIn }, () => {
        this.dashOffset = CHECK_LENGTH;
      });
    }
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      Path()
        .commands('M 2 12 L 9 19 L 26 3')
        .stroke(this.strokeColor())
        .strokeWidth(this.strokeWidth)
        .strokeLineCap(LineCapStyle.Round)
        .strokeLineJoin(LineJoinStyle.Round)
        .strokeDashArray([CHECK_LENGTH, CHECK_LENGTH])
        .strokeDashOffset(this.dashOffset)
        .fill('#00000000')
    }
    .width(this.boxSize)
    .height(this.boxSize)
    .accessibilityText(this.checked ? '已完成' : '未完成')
  }
}
