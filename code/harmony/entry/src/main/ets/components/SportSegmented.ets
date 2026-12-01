import { ALL_SPORTS, Sport } from '../common/Types';
import { Palette } from '../common/Theme';
import { Format } from '../common/Format';

/** 三段运动切换。运动中禁用，点按提示不能换类型（UX 7）。 */
@Component
export struct SportSegmented {
  @Prop current: Sport = Sport.Run;
  @Prop isEnabled: boolean = true;
  onChange: (sport: Sport) => void = (sport: Sport) => {
  };
  onBlocked: () => void = () => {
  };

  build() {
    Row() {
      ForEach(ALL_SPORTS, (sport: Sport) => {
        Text(Format.sportName(sport))
          .fontSize(13)
          .fontWeight(this.current === sport ? FontWeight.Medium : FontWeight.Regular)
          .fontColor(this.current === sport ? Palette.onLayer(sport) : $r('app.color.ink_secondary'))
          .textAlign(TextAlign.Center)
          .height(32)
          .layoutWeight(1)
          .borderRadius(16)
          .backgroundColor(this.current === sport ? Palette.layer(sport) : Color.Transparent)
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
    .height(36)
    .padding(2)
    .borderRadius(18)
    .backgroundColor($r('app.color.line'))
  }
}
