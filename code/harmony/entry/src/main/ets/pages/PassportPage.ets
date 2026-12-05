import { Palette, ThemeTokens } from '../common/Theme';
import { PassportResponse, StampItem } from '../services/ApiModels';
import { CityStamp, CityWeeklyResponse, CityWeeklyRow } from '../common/Types';
import { Format } from '../common/Format';
import { ApiClient } from '../services/ApiClient';
import { Nav } from '../services/Nav';
import { Logger } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'PassportPage';

/** FR-16：16 枚固定印章与称号。 */
@Component
export struct PassportPage {
  @State passport: PassportResponse = new PassportResponse();
  @State loading: boolean = true;
  @State failed: boolean = false;
  @State cityStamps: CityStamp[] = [];
  @State weekly: CityWeeklyResponse = new CityWeeklyResponse();
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;

  aboutToAppear(): void {
    this.load();
  }

  private load(): void {
    const run = async (): Promise<void> => {
      this.loading = true;
      this.failed = false;
      try {
        this.passport = await ApiClient.get().passport();
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
      }
      try {
        const stamps = await ApiClient.get().cityStamps();
        this.cityStamps = stamps.cities;
      } catch (error) {
        Logger.warn(TAG, 'city stamps failed ' + JSON.stringify(error));
      }
      try {
        this.weekly = await ApiClient.get().cityWeekly();
      } catch (error) {
        Logger.warn(TAG, 'city weekly failed ' + JSON.stringify(error));
      }
      this.loading = false;
    };
    run();
  }

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  /** 城市印章合计面积。 */
  private cityAreaM2(): number {
    let sum = 0;
    for (const stamp of this.cityStamps) {
      sum += stamp.areaM2;
    }
    return sum;
  }

  @Builder
  titleBar() {
    Row() {
      Text('‹')
        .fontSize(26)
        .fontColor(this.tokens().text)
        .width(40)
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          Nav.pop();
        })
      Text('印章护照')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.tokens().text)
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  stampCell(stamp: StampItem) {
    Column({ space: 5 }) {
      Stack({ alignContent: Alignment.Center }) {
        Circle()
          .width(46)
          .height(46)
          .fill(stamp.earned ? ThemeService.tokens().accent : Color.Transparent)
          .stroke(stamp.earned ? ThemeService.tokens().accent : this.tokens().line)
          .strokeWidth(1)
          .opacity(stamp.earned ? 0.18 : 1)
        Circle()
          .width(38)
          .height(38)
          .fill(Color.Transparent)
          .stroke(stamp.earned ? ThemeService.tokens().accent : this.tokens().line)
          .strokeWidth(1)
        Text(stamp.earned ? stamp.name.substring(0, 1) : '？')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor(stamp.earned ? ThemeService.tokens().accent : this.tokens().textSecondary)
      }
      .width(46)
      .height(46)

      Text(stamp.name)
        .fontSize(11)
        .fontColor(stamp.earned ? this.tokens().text : this.tokens().textSecondary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')
        .textAlign(TextAlign.Center)
      Text(stamp.earned ? '已获得' : '未解锁')
        .fontSize(9)
        .fontColor(stamp.earned ? ThemeService.tokens().accent : this.tokens().textSecondary)
        .width('100%')
        .textAlign(TextAlign.Center)
    }
    .width('100%')
    .padding({ top: 6, bottom: 6 })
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
              .color(this.tokens().textSecondary)
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.failed) {
          Column({ space: 12 }) {
            Text('印章护照暂时打不开')
              .fontSize(15)
              .fontColor(this.tokens().text)
            Text('重新加载')
              .fontSize(14)
              .fontColor(this.tokens().text)
              .height(40)
              .padding({ left: 16, right: 16 })
              .borderRadius(20)
              .borderWidth(1)
              .borderColor(this.tokens().line)
              .onClick(() => {
                this.load();
              })
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else {
          Column({ space: 6 }) {
            Text(this.passport.title)
              .fontSize(26)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.tokens().text)
              .width('100%')
            Text(this.passport.earnedCount.toString() + ' / ' +
              this.passport.total.toString() + ' 枚固定印章')
              .fontSize(13)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
            Text(this.cityStamps.length === 0
              ? '还没有城市印章。在有领地之后，每座城市会得到一枚。'
              : '城市印章 ' + this.cityStamps.length.toString() + ' 枚 · ' + Format.area(this.cityAreaM2()))
              .fontSize(11)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
          }
          .alignItems(HorizontalAlign.Start)
          .width('100%')
          .padding({ left: 16, right: 16, top: 8, bottom: 12 })

          if (this.cityStamps.length > 0) {
            Scroll() {
              Row({ space: 8 }) {
                ForEach(this.cityStamps, (stamp: CityStamp) => {
                  Column({ space: 2 }) {
                    Stack({ alignContent: Alignment.Center }) {
                      Circle()
                        .width(44)
                        .height(44)
                        .fill(ThemeService.tokens().text)
                        .opacity(0.1)
                      Text(stamp.city)
                        .fontSize(11)
                        .fontWeight(FontWeight.Medium)
                        .fontColor(ThemeService.tokens().text)
                        .maxLines(1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                        .width(42)
                        .textAlign(TextAlign.Center)
                    }
                    .width(44)
                    .height(44)
                    Text(Format.area(stamp.areaM2))
                      .fontSize(10)
                      .fontColor(this.tokens().textSecondary)
                  }
                  .width(66)
                }, (stamp: CityStamp) => stamp.city)
              }
              .padding({ left: 16, right: 16 })
            }
            .scrollable(ScrollDirection.Horizontal)
            .scrollBar(BarState.Off)
            .width('100%')
            .margin({ bottom: 8 })
          }

          if (this.weekly.cities.length > 0) {
            Column({ space: 4 }) {
              Text('本周城市战绩 · ' + this.weekly.weekId)
                .fontSize(12)
                .fontColor(this.tokens().textSecondary)
                .width('100%')
              ForEach(this.weekly.cities.slice(0, 3), (row: CityWeeklyRow) => {
                Row() {
                  Text(row.city)
                    .fontSize(13)
                    .fontColor(this.tokens().text)
                  Blank()
                  Text(Format.signedArea(row.netM2))
                    .fontSize(13)
                    .fontWeight(FontWeight.Medium)
                    .fontColor(row.netM2 >= 0 ? ThemeService.tokens().text : ThemeService.tokens().run)
                  Text(' · ' + row.sessionCount.toString() + ' 次')
                    .fontSize(11)
                    .fontColor(this.tokens().textSecondary)
                }
                .width('100%')
              }, (row: CityWeeklyRow) => row.city)
            }
            .width('100%')
            .padding({ left: 16, right: 16, bottom: 8 })
          }

          Grid() {
            ForEach(this.passport.stamps, (stamp: StampItem) => {
              GridItem() {
                this.stampCell(stamp)
              }
            }, (stamp: StampItem) => stamp.id)
          }
          .columnsTemplate('1fr 1fr 1fr 1fr')
          .columnsGap(8)
          .rowsGap(8)
          .width('100%')
          .layoutWeight(1)
          .padding({ left: 12, right: 12 })
          .scrollBar(BarState.Off)
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.tokens().surface)
    }
    .hideTitleBar(true)
    .backgroundColor(this.tokens().surface)
  }
}
