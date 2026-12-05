import { ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

/**
 * 2.1 等高骨架：占好真实内容的位置，内容到达后不跳版。
 * 目前提供列表行骨架；卡片骨架沿用同样的块尺寸。
 */
@Component
export struct SkeletonList {
  @Prop rows: number = 5;
  @Prop rowHeight: number = 72;
  @Prop showThumb: boolean = true;

  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private indexes(): number[] {
    const list: number[] = [];
    for (let i = 0; i < this.rows; i++) {
      list.push(i);
    }
    return list;
  }

  build() {
    Column() {
      ForEach(this.indexes(), (index: number) => {
        Row({ space: 12 }) {
          if (this.showThumb) {
            Rect()
              .width(56)
              .height(56)
              .radius(10)
              .fill(ThemeTokens.rgba(this.tokens().text, 0.08))
          }
          Column({ space: 8 }) {
            Rect()
              .width('52%')
              .height(12)
              .radius(6)
              .fill(ThemeTokens.rgba(this.tokens().text, 0.10))
            Rect()
              .width('78%')
              .height(10)
              .radius(5)
              .fill(ThemeTokens.rgba(this.tokens().text, 0.07))
            Rect()
              .width('36%')
              .height(10)
              .radius(5)
              .fill(ThemeTokens.rgba(this.tokens().text, 0.07))
          }
          .alignItems(HorizontalAlign.Start)
          .layoutWeight(1)
        }
        .width('100%')
        .height(this.rowHeight)
        .padding({ left: 16, right: 16 })
        .alignItems(VerticalAlign.Center)
        .backgroundColor(this.tokens().surface)
      }, (index: number) => index.toString())
    }
    .width('100%')
    .accessibilityText('正在加载')
  }
}
