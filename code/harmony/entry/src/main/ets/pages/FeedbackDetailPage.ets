import { FeedbackDetail, FeedbackHistoryEvent } from '../services/ApiModels';
import { FeedbackService } from '../services/FeedbackService';
import { Nav } from '../services/Nav';
import { FeedbackLabels } from '../common/FeedbackLabels';
import { FontSize, Palette } from '../common/Theme';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'FeedbackDetail';

/** 单条反馈：状态、官方答复、处理进展与提交信息。 */
@Component
export struct FeedbackDetailPage {
  @State detail: FeedbackDetail | null = null;
  @State loading: boolean = true;
  @State failed: boolean = false;

  aboutToAppear(): void {
    this.load();
  }

  private load(): void {
    const id = Nav.params.feedbackId;
    if (id.length === 0) {
      this.failed = true;
      this.loading = false;
      return;
    }
    const run = async (): Promise<void> => {
      this.loading = true;
      this.failed = false;
      try {
        this.detail = await FeedbackService.get().detail(id);
      } catch (error) {
        this.failed = true;
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      Text('反馈详情')
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  statusHeader(item: FeedbackDetail) {
    Column({ space: 6 }) {
      Text(FeedbackLabels.status(item.status))
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Medium)
        .fontColor(ThemeService.tokens().surfaceRaised)
        .padding({ left: 10, right: 10, top: 4, bottom: 4 })
        .borderRadius(99)
        .backgroundColor(FeedbackLabels.statusColor(item.status, ThemeService.tokens()))
      Text(FeedbackLabels.type(item.type) + ' · ' + FeedbackLabels.category(item.category))
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
      Text('提交于 ' + FeedbackLabels.time(item.createdAt) +
        (item.updatedAt !== item.createdAt ? ' · 更新于 ' + FeedbackLabels.time(item.updatedAt) : ''))
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
        .textAlign(TextAlign.Center)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Center)
    .padding(16)
    .borderRadius(14)
    .backgroundColor(ThemeService.tokens().surface)
  }

  @Builder
  replyCard(item: FeedbackDetail) {
    Column({ space: 6 }) {
      Text('官方答复')
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Medium)
        .fontColor(ThemeService.tokens().ride)
      Text(item.reply)
        .fontSize(FontSize.SMALL)
        .fontColor(ThemeService.tokens().text)
        .lineHeight(22)
        .width('100%')
    }
    .alignItems(HorizontalAlign.Start)
    .width('100%')
    .padding(14)
    .borderRadius(12)
    .backgroundColor(ThemeService.tokens().surfaceSunken)
  }

  @Builder
  eventRow(event: FeedbackHistoryEvent) {
    Row({ space: 10 }) {
      Circle()
        .width(8)
        .height(8)
        .fill(event.reply !== undefined && event.reply.length > 0
          ? ThemeService.tokens().ride : ThemeService.tokens().textSecondary)
        .margin({ top: 4 })

      Column({ space: 4 }) {
        Text(FeedbackLabels.time(event.at))
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
        if (event.reply !== undefined && event.reply.length > 0) {
          Text('官方答复')
            .fontSize(FontSize.CAPTION)
            .fontWeight(FontWeight.Medium)
            .fontColor(ThemeService.tokens().ride)
          Text(event.reply)
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().text)
            .lineHeight(20)
            .width('100%')
        } else {
          Text('状态更新为「' + FeedbackLabels.status(event.status) + '」')
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().text)
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ top: 4, bottom: 12 })
  }

  @Builder
  content(item: FeedbackDetail) {
    Column({ space: 16 }) {
      this.statusHeader(item)

      Column({ space: 6 }) {
        Text('我提交的内容')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
        Text(item.content)
          .fontSize(FontSize.SMALL)
          .fontColor(ThemeService.tokens().text)
          .lineHeight(22)
          .width('100%')
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .padding(14)
      .borderRadius(12)
      .backgroundColor(ThemeService.tokens().surface)

      if (item.reply.length > 0) {
        this.replyCard(item)
      }

      Column({ space: 4 }) {
        Text('处理进展')
          .fontSize(FontSize.SMALL)
          .fontWeight(FontWeight.Medium)
          .fontColor(ThemeService.tokens().text)
          .width('100%')
        ForEach(item.history, (event: FeedbackHistoryEvent) => {
          this.eventRow(event)
        }, (event: FeedbackHistoryEvent) => event.at + '_' + event.status + '_' +
          (event.reply !== undefined ? event.reply : ''))
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')

      if (item.hasLogs) {
        Text('已附带应用日志，管理员可在后台查看')
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
          .textAlign(TextAlign.Center)
      }

      if (item.imageCount > 0) {
        Text('已附带 ' + item.imageCount.toString() + ' 张截图，管理员可在后台查看')
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
          .textAlign(TextAlign.Center)
      }

      Text('版本 v' + item.appVersion + ' (' + item.versionCode + ')')
        .fontSize(FontSize.MICRO)
        .fontColor(ThemeService.tokens().textSecondary)
        .width('100%')
        .textAlign(TextAlign.Center)
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 8, bottom: 24 })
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
        } else if (this.failed || this.detail === null) {
          Column({ space: 12 }) {
            Text('这条反馈暂时打不开')
              .fontSize(FontSize.SMALL)
              .fontColor(ThemeService.tokens().text)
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
        } else {
          Scroll() {
            this.content(this.detail)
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
