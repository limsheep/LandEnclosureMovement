/** 空状态：一句主文案 + 可选文字按钮（UX 5.7 / 5.10 / 5.11）。 */
import { ThemeService } from '../services/ThemeService';
import { FontSize } from '../common/Theme';

@Component
export struct EmptyState {
  @Prop message: string = '';
  /** 第二行说明：告诉用户「这里会有什么」，不是重复主文案。 */
  @Prop hint: string = '';
  @Prop actionLabel: string = '';
  onAction: () => void = () => {
  };

  build() {
    Column({ space: 12 }) {
      Text(this.message)
        .fontSize(FontSize.BODY)
        .fontColor(ThemeService.tokens().textSecondary)
        .textAlign(TextAlign.Center)
        .padding({ left: 32, right: 32 })
      if (this.hint.length > 0) {
        Text(this.hint)
          .fontSize(FontSize.SMALL)
          .fontColor(ThemeService.tokens().textTertiary)
          .textAlign(TextAlign.Center)
          .padding({ left: 32, right: 32 })
      }
      if (this.actionLabel.length > 0) {
        Text(this.actionLabel)
          .fontSize(FontSize.BODY)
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
