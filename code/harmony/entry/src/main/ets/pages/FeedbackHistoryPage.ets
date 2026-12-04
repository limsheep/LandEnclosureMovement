import { FeedbackItem } from '../services/ApiModels';
import { FeedbackService } from '../services/FeedbackService';
import { Nav } from '../services/Nav';
import { FeedbackLabels } from '../common/FeedbackLabels';
import { Palette } from '../common/Theme';
import { Logger } from '../utils/Logger';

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
      Text('‹')
        .fontSize(26)
        .fontColor($r('app.color.ink'))
        .width(40)
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          Nav.pop();
        })
      Text('我的反馈')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
        .margin({ left: 4 })
      Blank()
      Text('刷新')
        .fontSize(13)
        .fontColor($r('app.color.ink_secondary'))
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
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
        Blank()
        Text(FeedbackLabels.status(item.status))
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(Palette.WHITE)
          .padding({ left: 8, right: 8, top: 3, bottom: 3 })
          .borderRadius(99)
          .backgroundColor(FeedbackLabels.statusColor(item.status))
      }
      .width('100%')

      Text(item.content)
        .fontSize(15)
        .fontColor($r('app.color.ink'))
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')

      if (item.reply.length > 0) {
        Column({ space: 3 }) {
          Text('官方答复')
            .fontSize(11)
            .fontColor(Palette.RIDE)
          Text(item.reply)
            .fontSize(13)
            .fontColor($r('app.color.ink'))
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .width('100%')
        }
        .alignItems(HorizontalAlign.Start)
        .width('100%')
        .padding(10)
        .borderRadius(10)
        .backgroundColor($r('app.color.paper'))
      }

      Row() {
        Text(FeedbackLabels.time(item.createdAt))
          .fontSize(11)
          .fontColor($r('app.color.ink_secondary'))
        Blank()
        Text('查看详情')
          .fontSize(12)
          .fontColor($r('app.color.ink'))
          .height(28)
          .padding({ left: 8, right: 8 })
          .onClick(() => {
            this.openDetail(item);
          })
        Text('›')
          .fontSize(18)
          .fontColor($r('app.color.ink_secondary'))
      }
      .width('100%')
    }
    .width('100%')
    .padding(14)
    .borderRadius(14)
    .backgroundColor($r('app.color.sheet'))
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
              .color($r('app.color.ink_secondary'))
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.failed) {
          Column({ space: 12 }) {
            Text('暂时看不到反馈')
              .fontSize(15)
              .fontColor($r('app.color.ink'))
            Text('检查网络后再试一次')
              .fontSize(13)
              .fontColor($r('app.color.ink_secondary'))
            Text('重新加载')
              .fontSize(14)
              .fontColor($r('app.color.ink'))
              .height(40)
              .padding({ left: 16, right: 16 })
              .borderRadius(20)
              .borderWidth(1)
              .borderColor($r('app.color.line'))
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
              .fontSize(16)
              .fontColor($r('app.color.ink'))
            Text('在「问题与建议」里提交后，处理进展会出现在这里。')
              .fontSize(13)
              .fontColor($r('app.color.ink_secondary'))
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
      .backgroundColor($r('app.color.paper'))
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
  }
}
