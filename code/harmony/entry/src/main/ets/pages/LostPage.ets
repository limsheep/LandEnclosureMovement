import { Format } from '../common/Format';
import { FontSize, Palette, Space } from '../common/Theme';
import { Sport } from '../common/Types';
import { LostItem, LostResponse } from '../services/ApiModels';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { AppIcon } from '../components/AppIcon';
import { AppText } from '../components/AppText';
import { Copy } from '../common/Copy';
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
      BackButton()
      Text('失地')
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
  card(item: LostItem) {
    Column({ space: 6 }) {
      Row() {
        Text(Format.sportName(item.sport as Sport))
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
        Blank()
        Text('剩 ' + item.daysLeft.toString() + ' 天可夺回')
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().accent)
      }
      .width('100%')
      Text('被 ' + item.counterPartyNickname + ' 拿走 ' + Format.area(item.areaM2))
        .fontSize(FontSize.SMALL)
        .fontColor(ThemeService.tokens().text)
        .width('100%')
      Text(Format.recordTime(item.occurredAt))
        .fontSize(FontSize.MICRO)
        .fontColor(ThemeService.tokens().textSecondary)
        .width('100%')
      Row() {
        Blank()
        Row({ space: 2 }) {
          AppText({ text: '去看看', role: 'caption', color: ThemeService.tokens().text })
          AppIcon({ name: 'chevronRight', iconSize: 12, color: ThemeService.tokens().text })
        }
        .height(44)
        .accessibilityText('去看看')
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
        } else if (this.data.items.length === 0) {
          Column({ space: 8 }) {
            Text('最近 7 天没有失地')
              .fontSize(FontSize.SMALL)
              .fontColor(ThemeService.tokens().textSecondary)
              .textAlign(TextAlign.Center)
            Text(Copy.emptyLostHint())
              .fontSize(FontSize.CAPTION)
              .fontColor(ThemeService.tokens().textTertiary)
              .textAlign(TextAlign.Center)
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
          .padding(32)
        } else {
          Scroll() {
            Column({ space: 10 }) {
              Text('7 天内重新圈回失地面积的 50% 可夺回。')
                .fontSize(FontSize.MICRO)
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
