import { Format } from '../common/Format';
import { Palette, Space } from '../common/Theme';
import { Sport } from '../common/Types';
import { LostItem, LostResponse } from '../services/ApiModels';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { Logger } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'LostPage';

/** FR-15：失地卡与 7 天夺回窗口。 */
@Component
export struct LostPage {
  @State data: LostResponse = new LostResponse();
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
        this.data = await ApiClient.get().lost();
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  private lookAt(item: LostItem): void {
    AppStorage.setOrCreate<string>('focusSport', item.sport);
    if (item.bbox.length === 4) {
      AppStorage.setOrCreate<number[]>('focusBbox', item.bbox);
    }
    AppStore.get().focusGeometry = null;
    Nav.clearToRoot();
    AppStorage.setOrCreate<number>('homeTabIndex', 0);
  }

  @Builder
  titleBar() {
    Row() {
      Text('‹')
        .fontSize(26)
        .fontColor(ThemeService.tokens().text)
        .width(40)
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          Nav.pop();
        })
      Text('失地')
        .fontSize(20)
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
  card(item: LostItem) {
    Column({ space: 6 }) {
      Row() {
        Text(Format.sportName(item.sport as Sport))
          .fontSize(11)
          .fontColor(ThemeService.tokens().textSecondary)
        Blank()
        Text('剩 ' + item.daysLeft.toString() + ' 天可夺回')
          .fontSize(11)
          .fontColor(ThemeService.tokens().accent)
      }
      .width('100%')
      Text('被 ' + item.counterPartyNickname + ' 拿走 ' + Format.area(item.areaM2))
        .fontSize(15)
        .fontColor(ThemeService.tokens().text)
        .width('100%')
      Text(Format.recordTime(item.occurredAt))
        .fontSize(11)
        .fontColor(ThemeService.tokens().textSecondary)
        .width('100%')
      Row() {
        Blank()
        Text('去看看  ›')
          .fontSize(12)
          .fontColor(ThemeService.tokens().text)
          .height(32)
          .onClick(() => {
            this.lookAt(item);
          })
      }
      .width('100%')
    }
    .width('100%')
    .padding(14)
    .borderRadius(12)
    .backgroundColor(ThemeService.tokens().surface)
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
            Text('失地卡暂时打不开')
              .fontSize(15)
              .fontColor(ThemeService.tokens().text)
            Text('重新加载')
              .fontSize(14)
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
        } else if (this.data.items.length === 0) {
          Text('最近 7 天没有失地')
            .fontSize(14)
            .fontColor(ThemeService.tokens().textSecondary)
            .width('100%')
            .layoutWeight(1)
            .textAlign(TextAlign.Center)
            .padding(32)
        } else {
          Scroll() {
            Column({ space: 10 }) {
              Text('7 天内重新圈回失地面积的 50% 可夺回。')
                .fontSize(11)
                .fontColor(ThemeService.tokens().textSecondary)
                .width('100%')
              ForEach(this.data.items, (item: LostItem) => {
                this.card(item)
              }, (item: LostItem) => item.id)
            }
            .padding(16)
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
