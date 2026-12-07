import { TypeScale, TypeSpec } from '../common/DesignTokens';
import { ThemeService } from '../services/ThemeService';

/**
 * 2.2 唯一文字入口：按 8 档字阶渲染，不在页面里直接写字号/行高。
 * role: display | h1 | h2 | h3 | body | bodySmall | caption | micro
 */
@Component
export struct AppText {
  @Prop text: string = '';
  @Prop role: string = 'body';
  @Prop color: string = '';
  @Prop textAlignValue: TextAlign = TextAlign.Start;
  @Prop maxLinesValue: number = 0;
  @Prop ellipsisValue: boolean = false;
  @Prop tabular: boolean = false;
  /** 传值后内层 Text 才拿到宽度，居中/省略号才会生效（外层给自定义组件设 width 进不到里面）。 */
  @Prop textWidth: string = '';

  private spec(): TypeSpec {
    return TypeScale.of(this.role);
  }

  private fontColor(): string {
    return this.color.length > 0 ? this.color : ThemeService.tokens().text;
  }

  build() {
    if (this.textWidth.length > 0) {
      Text(this.text)
        .fontSize(this.spec().size)
        .lineHeight(this.spec().lineHeight)
        .fontWeight(this.spec().weight)
        .letterSpacing(this.spec().tracking)
        .fontColor(this.fontColor())
        .textAlign(this.textAlignValue)
        .maxLines(this.maxLinesValue > 0 ? this.maxLinesValue : 999)
        .textOverflow({ overflow: this.ellipsisValue ? TextOverflow.Ellipsis : TextOverflow.Clip })
        .fontFeature(this.tabular ? '"tnum" 1' : '')
        .width(this.textWidth)
    } else {
      Text(this.text)
        .fontSize(this.spec().size)
        .lineHeight(this.spec().lineHeight)
        .fontWeight(this.spec().weight)
        .letterSpacing(this.spec().tracking)
        .fontColor(this.fontColor())
        .textAlign(this.textAlignValue)
        .maxLines(this.maxLinesValue > 0 ? this.maxLinesValue : 999)
        .textOverflow({ overflow: this.ellipsisValue ? TextOverflow.Ellipsis : TextOverflow.Clip })
        .fontFeature(this.tabular ? '"tnum" 1' : '')
    }
  }
}
