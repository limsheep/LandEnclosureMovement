import { ALL_SPORTS, Sport } from '../common/Types';
import { Format } from '../common/Format';
import { FontSize, ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

/** 2.1 三段运动切换：主题化 + 选中态。跟手波纹按使用反馈去掉。 */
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

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  build() {
    Row() {
      ForEach(ALL_SPORTS, (sport: Sport) => {
        Text(Format.sportName(sport))
          .fontSize(FontSize.SMALL)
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
    .clip(true)
    .borderRadius(18)
    .backgroundColor(this.tokens().surfaceSunken)
    .borderWidth(this.tokens().isGlass() ? 1 : 0)
    .borderColor(this.tokens().line)
  }
}
