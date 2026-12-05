import { ALL_SPORTS, Sport } from '../common/Types';
import { Format } from '../common/Format';
import { ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

/** 2.1 三段运动切换：主题化 + 跟手波纹 + 按压回弹。 */
@Component
export struct SportSegmented {
  @Prop current: Sport = Sport.Run;
  @Prop isEnabled: boolean = true;
  onChange: (sport: Sport) => void = (sport: Sport) => {
  };
  onBlocked: () => void = () => {
  };

  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State private rippleX: number = 0;
  @State private rippleY: number = 0;
  @State private rippleProgress: number = 0;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      if (this.rippleProgress > 0) {
        Circle()
          .width(72 * this.rippleProgress)
          .height(72 * this.rippleProgress)
          .fill(ThemeTokens.rgba(this.tokens().accent, 0.12))
          .position({
            x: this.rippleX - 36 * this.rippleProgress,
            y: this.rippleY - 36 * this.rippleProgress
          })
      }
      Row() {
        ForEach(ALL_SPORTS, (sport: Sport) => {
          Text(Format.sportName(sport))
            .fontSize(13)
            .fontWeight(this.current === sport ? FontWeight.Medium : FontWeight.Regular)
            .fontColor(this.current === sport ? this.tokens().onLayer(sport) : this.tokens().textSecondary)
            .textAlign(TextAlign.Center)
            .constraintSize({ minHeight: 32 })
            .padding({ top: 2, bottom: 2 })
            .layoutWeight(1)
            .borderRadius(16)
            .backgroundColor(this.current === sport ? this.tokens().layer(sport) : '#00000000')
            .opacity(this.isEnabled ? 1 : 0.5)
            .onClick(() => {
              if (!this.isEnabled) {
                this.onBlocked();
                return;
              }
              if (this.current !== sport) {
                this.onChange(sport);
              }
            })
        }, (sport: Sport) => sport)
      }
      .width('100%')
      .constraintSize({ minHeight: 36 })
      .padding(2)
      .borderRadius(18)
      .backgroundColor(this.tokens().surfaceSunken)
    }
    .width('100%')
    .constraintSize({ minHeight: 36 })
    .clip(true)
    .borderRadius(18)
    .borderWidth(this.tokens().isGlass() ? 1 : 0)
    .borderColor(this.tokens().line)
    .onTouch((event: TouchEvent) => {
      if (event.type === TouchType.Down) {
        this.rippleX = event.touches[0].x;
        this.rippleY = event.touches[0].y;
        this.rippleProgress = 0;
        animateTo({ duration: 420, curve: Curve.EaseOut }, () => {
          this.rippleProgress = 1;
        });
      }
    })
  }
}
