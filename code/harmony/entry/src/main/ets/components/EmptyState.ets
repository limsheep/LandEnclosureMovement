/** 空状态：一句主文案 + 可选文字按钮（UX 5.7 / 5.10 / 5.11）。 */
import { ThemeService } from '../services/ThemeService';

@Component
export struct EmptyState {
  @Prop message: string = '';
  @Prop actionLabel: string = '';
  onAction: () => void = () => {
  };

  build() {
    Column({ space: 12 }) {
      Text(this.message)
        .fontSize(15)
        .fontColor(ThemeService.tokens().textSecondary)
        .textAlign(TextAlign.Center)
        .padding({ left: 32, right: 32 })
      if (this.actionLabel.length > 0) {
        Text(this.actionLabel)
          .fontSize(15)
          .fontColor(ThemeService.tokens().text)
          .fontWeight(FontWeight.Medium)
          .padding({ left: 12, right: 12, top: 8, bottom: 8 })
          .onClick(() => {
            this.onAction();
          })
      }
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
  }
}
