import { Format } from '../common/Format';
import { FontSize, Palette, Space } from '../common/Theme';
import { Geometry, Sport } from '../common/Types';
import { OpponentEntry, OpponentResponse } from '../services/ApiModels';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { Events, EventBus } from '../utils/EventBus';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { AppIcon } from '../components/AppIcon';
import { AppText } from '../components/AppText';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'OpponentsPage';

/** FR-15：以地图中心为圆心的 5 km 对手雷达，只读公开领地。 */
@Component
export struct OpponentsPage {
  @State data: OpponentResponse = new OpponentResponse();
  @State loading: boolean = true;
  @State failed: boolean = false;
  private bbox: number[] = [];

  aboutToAppear(): void {
    const box = Nav.params.bbox;
    this.bbox = box !== null && box.length === 4
      ? box : [120.1, 30.2, 120.2, 30.3];
    this.load();
  }

  private load(): void {
    const run = async (): Promise<void> => {
      this.loading = true;
      this.failed = false;
      try {
        this.data = await ApiClient.get().opponents(Nav.params.sport, this.bbox);
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  private rectangleOf(box: number[]): Geometry {
    const ring: number[][] = [
      [box[0], box[1]],
      [box[2], box[1]],
      [box[2], box[3]],
      [box[0], box[3]],
      [box[0], box[1]]
    ];
    const geometry = new Geometry();
    geometry.type = 'MultiPolygon';
    geometry.coordinates = [[ring]];
    return geometry;
  }

  private lookAt(entry: OpponentEntry): void {
    AppStorage.setOrCreate<string>('focusSport', this.data.sport);
    if (entry.bbox !== null && entry.bbox.length === 4) {
      AppStorage.setOrCreate<number[]>('focusBbox', entry.bbox);
      AppStore.get().focusGeometry = this.rectangleOf(entry.bbox);
      EventBus.emit(Events.TERRITORIES, 'focus');
    }
    Nav.clearToRoot();
    AppStorage.setOrCreate<number>('homeTabIndex', 0);
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      Text('对手雷达')
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .margin({ left: 4 })
      Blank()
      Text('5 km')
        .fontSize(FontSize.MICRO)
        .fontColor(ThemeService.tokens().textSecondary)
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  row(entry: OpponentEntry, index: number) {
    Column({ space: 6 }) {
      Row({ space: 8 }) {
        Text((index + 1).toString())
          .fontSize(FontSize.SMALL)
          .fontColor(index === 0 ? ThemeService.tokens().accent : ThemeService.tokens().textSecondary)
          .width(20)
        Text(entry.user.nickname)
          .fontSize(FontSize.SMALL)
          .fontWeight(FontWeight.Medium)
          .fontColor(ThemeService.tokens().text)
          .layoutWeight(1)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(Format.area(entry.areaM2))
          .fontSize(FontSize.SMALL)
          .fontWeight(FontWeight.Medium)
          .fontColor(ThemeService.tokens().text)
      }
      .width('100%')
      Row() {
        Text('与我相差 ' + Format.signedArea(entry.diffM2) + ' · ' +
          entry.territoryCount.toString() + ' 块')
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
        Blank()
        Row({ space: 2 }) {
          AppText({ text: '看领地', role: 'caption', color: ThemeService.tokens().text })
          AppIcon({ name: 'chevronRight', iconSize: 12, color: ThemeService.tokens().text })
        }
        .height(44)
        .accessibilityText('看领地')
        .onClick(() => {
          this.lookAt(entry);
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
            Text('对手雷达暂时打不开')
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
            Column({ space: 10 }) {
              Text('以当前地图中心 5 km 内的公开领地为准，不读取对手实时位置。')
                .fontSize(FontSize.MICRO)
                .fontColor(ThemeService.tokens().textSecondary)
                .width('100%')
              if (this.data.opponents.length === 0) {
                Text('附近暂时没有其他制图师')
                  .fontSize(FontSize.SMALL)
                  .fontColor(ThemeService.tokens().textSecondary)
                  .width('100%')
                  .textAlign(TextAlign.Center)
                  .padding(32)
              } else {
                ForEach(this.data.opponents, (entry: OpponentEntry, index: number) => {
                  this.row(entry, index)
                }, (entry: OpponentEntry) => entry.user.id)
              }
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
