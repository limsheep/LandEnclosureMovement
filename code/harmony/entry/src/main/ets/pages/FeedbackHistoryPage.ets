import { FeedbackItem } from '../services/ApiModels';
import { FeedbackService } from '../services/FeedbackService';
import { Nav } from '../services/Nav';
import { FeedbackLabels } from '../common/FeedbackLabels';
import { FontSize, Palette } from '../common/Theme';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { AppIcon } from '../components/AppIcon';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'FeedbackHistory';

/** 我的反馈：处理进展与最新答复。 */
@Component
export struct FeedbackHistoryPage {
  @State items: FeedbackItem[] = [];
  @State loading: boolean = true;
  @State failed: boolean = false;

  aboutToAppear(): void {
    this.load();
  }

  private load(): void {
    const run = async (): Promise<void> => {
      this.loading = true;
      this.failed = false;
      try {
        this.items = await FeedbackService.get().history();
      } catch (error) {
        this.failed = true;
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  private openDetail(item: FeedbackItem): void {
    Nav.params.feedbackId = item.id;
    Nav.push(Nav.FEEDBACK_DETAIL);
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      Text('我的反馈')
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .margin({ left: 4 })
      Blank()
      Text('刷新')
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
        .height(40)
        .padding({ left: 8, right: 8 })
        .onClick(() => {
          this.load();
        })
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  itemCard(item: FeedbackItem) {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Text(FeedbackLabels.type(item.type) + ' · ' + FeedbackLabels.category(item.category))
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
        Blank()
        Text(FeedbackLabels.status(item.status))
          .fontSize(FontSize.CAPTION)
          .fontWeight(FontWeight.Medium)
          .fontColor(ThemeService.tokens().surfaceRaised)
          .padding({ left: 8, right: 8, top: 3, bottom: 3 })
          .borderRadius(99)
          .backgroundColor(FeedbackLabels.statusColor(item.status, ThemeService.tokens()))
      }
      .width('100%')

      Text(item.content)
        .fontSize(FontSize.SMALL)
        .fontColor(ThemeService.tokens().text)
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')

      if (item.reply.length > 0) {
        Column({ space: 3 }) {
          Text('官方答复')
            .fontSize(FontSize.MICRO)
            .fontColor(ThemeService.tokens().ride)
          Text(item.reply)
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().text)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .width('100%')
        }
        .alignItems(HorizontalAlign.Start)
        .width('100%')
        .padding(10)
        .borderRadius(10)
        .backgroundColor(ThemeService.tokens().canvas)
      }

      Row() {
        // 时间是数据：让出宽度，挤的时候折行（最多两行），不做省略号。
        Text(FeedbackLabels.time(item.createdAt))
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
          .maxLines(2)
          .layoutWeight(1)
        // 下钻箭头固定槽位：槽位常驻 20vp，箭头 16vp 贴齐卡片 14vp 内边距。
        // 「查看详情 + 箭头」整组不参与压缩：四个字和箭头永远完整，挤不到、也截不掉。
        // 点击只挂在整张卡上（见下方 onClick）：这里不再单独挂 onClick，
        // 免得「文字/箭头」与整卡两处都接点击、各推一次详情。
        Row({ space: 8 }) {
          Text('查看详情')
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().text)
            .maxLines(1)
            .constraintSize({ minHeight: 28 })
          Column() {
            AppIcon({ name: 'chevronRight', iconSize: 16, color: ThemeService.tokens().textSecondary })
          }
          .width(20)
          .alignItems(HorizontalAlign.End)
          .flexShrink(0)
        }
        .constraintSize({ minWidth: 44, minHeight: 28 })
        .flexShrink(0)
        .alignItems(VerticalAlign.Center)
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .padding(14)
    .borderRadius(14)
    .backgroundColor(ThemeService.tokens().surface)
    .onClick(() => {
      this.openDetail(item);
    })
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()
        if (this.loading) {
          Column() {
            LoadingProgress()
              .width(32)
              .height(32)
              .color(ThemeService.tokens().textSecondary)
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.failed) {
          Column({ space: 12 }) {
            Text('暂时看不到反馈')
              .fontSize(FontSize.SMALL)
              .fontColor(ThemeService.tokens().text)
            Text('检查网络后再试一次')
              .fontSize(FontSize.CAPTION)
              .fontColor(ThemeService.tokens().textSecondary)
            Text('重新加载')
              .fontSize(FontSize.SMALL)
              .fontColor(ThemeService.tokens().text)
              .height(40)
              .padding({ left: 16, right: 16 })
              .borderRadius(20)
              .borderWidth(1)
              .borderColor(ThemeService.tokens().line)
              .onClick(() => {
                this.load();
              })
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.items.length === 0) {
          Column({ space: 10 }) {
            Text('还没有反馈')
              .fontSize(FontSize.BODY)
              .fontColor(ThemeService.tokens().text)
            Text('在「问题与建议」里提交后，处理进展会出现在这里。')
              .fontSize(FontSize.CAPTION)
              .fontColor(ThemeService.tokens().textSecondary)
              .textAlign(TextAlign.Center)
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
          .padding(24)
        } else {
          Scroll() {
            Column({ space: 10 }) {
              ForEach(this.items, (item: FeedbackItem) => {
                this.itemCard(item)
              }, (item: FeedbackItem) => item.id)
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 8, bottom: 24 })
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor(ThemeService.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
