import { FontSize, ThemeTokens } from '../common/Theme';
import { PassportResponse, StampItem } from '../services/ApiModels';
import { CityStamp, CityWeeklyResponse, CityWeeklyRow } from '../common/Types';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { ApiClient } from '../services/ApiClient';
import { Nav } from '../services/Nav';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { AppText } from '../components/AppText';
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
      BackButton()
      AppText({ text: '印章护照', role: 'h2', color: this.tokens().text })
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .constraintSize({ minHeight: 56 })
    .padding({ left: 8, right: 20, top: 4, bottom: 4 })
  }

  @Builder
  stampCell(stamp: StampItem) {
    Column({ space: 6 }) {
      Stack({ alignContent: Alignment.Center }) {
        Circle()
          .width(46)
          .height(46)
          .fill(stamp.earned ? this.tokens().accent : Color.Transparent)
          .stroke(stamp.earned ? this.tokens().accent : this.tokens().line)
          .strokeWidth(1)
          .opacity(stamp.earned ? 0.18 : 1)
        Circle()
          .width(38)
          .height(38)
          .fill(Color.Transparent)
          .stroke(stamp.earned ? this.tokens().accent : this.tokens().line)
          .strokeWidth(1)
        Text(stamp.earned ? stamp.name.substring(0, 1) : '？')
          .fontSize(FontSize.BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor(stamp.earned ? this.tokens().accent : this.tokens().textSecondary)
          .textAlign(TextAlign.Center)
          .width(38)
      }
      .width(46)
      .height(46)

      AppText({ text: stamp.name, role: 'caption', color: stamp.earned ? this.tokens().text : this.tokens().textSecondary,
        textAlignValue: TextAlign.Center, maxLinesValue: 1, ellipsisValue: true, textWidth: '100%' })
      AppText({ text: stamp.earned ? '已获得' : '未解锁', role: 'micro',
        color: stamp.earned ? this.tokens().accent : this.tokens().textSecondary,
        textAlignValue: TextAlign.Center, textWidth: '100%' })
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
            AppText({ text: '印章护照暂时打不开', role: 'body', color: this.tokens().text })
            AppText({ text: '重新加载', role: 'bodySmall', color: this.tokens().text,
              textAlignValue: TextAlign.Center })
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
            AppText({ text: this.passport.title, role: 'h1', color: this.tokens().text })
              .width('100%')
            AppText({ text: this.passport.earnedCount.toString() + ' / ' +
              this.passport.total.toString() + ' 枚固定印章', role: 'bodySmall', color: this.tokens().textSecondary })
              .width('100%')
            AppText({ text: this.cityStamps.length === 0
              ? '还没有城市印章。在有领地之后，每座城市会得到一枚。'
              : '城市印章 ' + this.cityStamps.length.toString() + ' 枚 · ' + Format.area(this.cityAreaM2()),
              role: 'caption', color: this.tokens().textSecondary })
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
                        .fontSize(FontSize.CAPTION)
                        .fontWeight(FontWeight.Medium)
                        .fontColor(ThemeService.tokens().text)
                        .maxLines(1)
                        .textOverflow({ overflow: TextOverflow.Ellipsis })
                        .width(42)
                        .textAlign(TextAlign.Center)
                    }
                    .width(44)
                    .height(44)
                    AppText({ text: Format.area(stamp.areaM2), role: 'micro', color: this.tokens().textSecondary })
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
              AppText({ text: '本周城市战绩 · ' + this.weekly.weekId, role: 'caption', color: this.tokens().textSecondary })
                .width('100%')
              ForEach(this.weekly.cities.slice(0, 3), (row: CityWeeklyRow) => {
                Row() {
                  AppText({ text: row.city, role: 'bodySmall', color: this.tokens().text })
                  Blank()
                  if (row.netM2 === 0 && row.sessionCount > 0) {
                    AppText({ text: Copy.cityNoLoop(), role: 'bodySmall', color: this.tokens().textSecondary })
                  } else {
                    AppText({ text: Format.signedArea(row.netM2), role: 'bodySmall',
                      color: row.netM2 >= 0 ? ThemeService.tokens().text : ThemeService.tokens().run })
                  }
                  AppText({ text: ' · ' + row.sessionCount.toString() + ' 次', role: 'micro',
                    color: this.tokens().textSecondary })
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
          .columnsGap(4)
          .rowsGap(12)
          .width('100%')
          .layoutWeight(1)
          .padding({ left: 12, right: 12 })
          .scrollBar(BarState.Off)
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(this.tokens().canvas)
  }
}
