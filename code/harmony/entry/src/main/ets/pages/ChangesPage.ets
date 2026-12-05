import { Format } from '../common/Format';
import { Palette, Space } from '../common/Theme';
import { ChangeItem, ChangesResponse } from '../services/ApiModels';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { Logger } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'ChangesPage';

/** FR-18：最近 7 天公开领地变化。当前先用列表呈现，地图叠加待后续。 */
@Component
export struct ChangesPage {
  @State data: ChangesResponse = new ChangesResponse();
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
        this.data = await ApiClient.get().changes(Nav.params.sport);
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  private lookAt(item: ChangeItem): void {
    if (item.bbox.length !== 4) {
      return;
    }
    AppStorage.setOrCreate<string>('focusSport', this.data.sport);
    AppStorage.setOrCreate<number[]>('focusBbox', item.bbox);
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
      Text('近 7 天变化')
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
  row(item: ChangeItem) {
    Row({ space: 10 }) {
      Column()
        .width(8)
        .height(8)
        .borderRadius(4)
        .backgroundColor(item.type === 'gained' ? ThemeService.tokens().ride : ThemeService.tokens().danger)
        .margin({ top: 6 })
      Column({ space: 3 }) {
        Text(item.type === 'gained'
          ? item.user.nickname + ' 圈下 ' + Format.area(item.areaM2)
          : item.user.nickname + ' 失去 ' + Format.area(item.areaM2))
          .fontSize(14)
          .fontColor(ThemeService.tokens().text)
          .width('100%')
        Text(Format.recordTime(item.at))
          .fontSize(11)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Text('看位置')
        .fontSize(11)
        .fontColor(ThemeService.tokens().text)
        .height(32)
        .onClick(() => {
          this.lookAt(item);
        })
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: 16, right: 16, top: 10, bottom: 10 })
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
            Text('变化暂时打不开')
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
          Text('这 7 天还没有人改图')
            .fontSize(14)
            .fontColor(ThemeService.tokens().textSecondary)
            .width('100%')
            .layoutWeight(1)
            .textAlign(TextAlign.Center)
            .padding(32)
        } else {
          Scroll() {
            Column() {
              ForEach(this.data.items, (item: ChangeItem) => {
                this.row(item)
                Divider()
                  .color(ThemeService.tokens().line)
                  .strokeWidth(1)
                  .margin({ left: 34, right: 16 })
              }, (item: ChangeItem) => item.id)
            }
            .width('100%')
            .padding({ bottom: 24 })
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
