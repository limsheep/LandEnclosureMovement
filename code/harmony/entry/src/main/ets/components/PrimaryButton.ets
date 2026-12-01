import { Palette } from '../common/Theme';

/** 主按钮：48 vp 高，圆角 24 vp（UX 3.3）。 */
@Component
export struct PrimaryButton {
  @Prop label: string = '';
  @Prop isEnabled: boolean = true;
  @Prop fillColor: string = Palette.INK;
  @Prop textColor: string = Palette.WHITE;
  @Prop outlined: boolean = false;
  onTap: () => void = () => {
  };

  build() {
    Button(this.label)
      .type(ButtonType.Normal)
      .fontSize(16)
      .fontWeight(FontWeight.Medium)
      .fontColor(this.outlined ? $r('app.color.ink') : this.textColor)
      .backgroundColor(this.outlined ? Color.Transparent : this.fillColor)
      .borderWidth(this.outlined ? 1 : 0)
      .borderColor($r('app.color.line'))
      .height(48)
      .width('100%')
      .borderRadius(24)
      .enabled(this.isEnabled)
      .opacity(this.isEnabled ? 1 : 0.4)
      .onClick(() => {
        if (this.isEnabled) {
          this.onTap();
        }
      })
  }
}
