import { ALL_SPORTS, Sport } from '../common/Types';
import { Format } from '../common/Format';
import { Ui31 } from '../common/Ui31';
import { ThemeService } from '../services/ThemeService';

/**
 * 3.1 三段运动切换。
 *
 * 选中态是深色胶囊 + 一枚运动色圆点，未选中只有文字；轨道用下沉色，
 * 整块 36 高、圆角 999，和地图头部卡里的其他元素同一套圆角语言。
 */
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

  private isDark(): boolean {
    ThemeService.tokens().dark = this.dark;
    return this.dark;
  }

  private dotColor(sport: Sport): string {
    if (sport === Sport.Ride) {
      return Ui31.ride();
    }
    if (sport === Sport.Walk) {
      return Ui31.walk();
    }
    return Ui31.run();
  }

  build() {
    Row({ space: 2 }) {
      ForEach(ALL_SPORTS, (sport: Sport) => {
        Row({ space: 6 }) {
          Column()
            .width(5)
            .height(5)
            .borderRadius(3)
            .backgroundColor(this.dotColor(sport))
            .opacity(this.current === sport ? 1 : 0.75)
          Text(Format.sportName(sport))
            .fontSize(Ui31.T_SMALL)
            .fontWeight(this.current === sport ? FontWeight.Medium : FontWeight.Regular)
            .fontColor(this.current === sport ? Ui31.onInk() : Ui31.muted())
        }
        .layoutWeight(1)
        .height(32)
        .justifyContent(FlexAlign.Center)
        .borderRadius(999)
        .backgroundColor(this.current === sport ? Ui31.ink() : '#00000000')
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
    .constraintSize({ minHeight: 38 })
    .padding(3)
    .clip(true)
    .borderRadius(999)
    .backgroundColor(Ui31.sunken())
  }
}
