import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { FontSize, Palette } from '../common/Theme';
import { LeaderboardEntry, LeaderboardResponse, Sport, User } from '../common/Types';
import { EmptyState } from '../components/EmptyState';
import { SportSegmented } from '../components/SportSegmented';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { AppText } from '../components/AppText';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'LeaderboardPage';
const SCOPE_CITY: string = 'city';
const SCOPE_NATIONAL: string = 'national';

/** 排行榜（UX 5.10 / FR-7）。运动层 + 城市/全国，本人固定在底部。 */
@Component
export struct LeaderboardPage {
  @State sport: Sport = Sport.Run;
  @State scope: string = SCOPE_CITY;
  @State entries: LeaderboardEntry[] = [];
  @State me: LeaderboardEntry | null = null;
  @State cityName: string = '';
  @State failed: boolean = false;
  @State loaded: boolean = false;

  aboutToAppear(): void {
    EventBus.on(Events.LAYERS, this.onLayersChanged);
    const store = AppStore.get();
    this.sport = Nav.params.sportProvided ? Nav.params.sport : store.selectedSport;
    const city: string | null = store.city;
    this.cityName = city === null ? '' : city;
    this.fetch();
  }

  aboutToDisappear(): void {
    EventBus.off(Events.LAYERS, this.onLayersChanged);
  }

  private onLayersChanged = (payload: string): void => {
    this.fetch();
  };

  private fetch(): void {
    const run = async (): Promise<void> => {
      const sport: Sport = this.sport;
      const scope: string = this.scope;
      const store = AppStore.get();
      const storeCity: string | null = store.city;
      let city: string = '';
      if (scope === SCOPE_CITY) {
        city = storeCity === null ? '' : storeCity;
      }
      try {
        const response: LeaderboardResponse = await ApiClient.get().leaderboard(sport, scope, city);
        if (sport !== this.sport || scope !== this.scope) {
          return;
        }
        this.entries = response.entries;
        this.me = response.me;
        const responseCity: string | null = response.city;
        if (responseCity !== null && responseCity.length > 0) {
          this.cityName = responseCity;
        }
        this.failed = false;
      } catch (error) {
        Logger.warn(TAG, 'leaderboard failed ' + JSON.stringify(error));
        if (sport === this.sport && scope === this.scope) {
          this.failed = true;
        }
      }
      this.loaded = true;
    };
    run();
  }

  private cityLabel(): string {
    return this.cityName.length > 0 ? this.cityName : '城市';
  }

  private avatarUrl(user: User): string {
    const url: string | null = user.avatarUrl;
    return url === null ? '' : url;
  }

  private initial(user: User): string {
    return user.nickname.length > 0 ? user.nickname.substring(0, 1) : '?';
  }

  private currentMe(): LeaderboardEntry {
    const me = this.me;
    if (me === null) {
      return new LeaderboardEntry();
    }
    return me;
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      AppText({ text: '排行榜', role: 'h2', color: ThemeService.tokens().text })
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .constraintSize({ minHeight: 52 })
    .padding({ left: 8, right: 16, top: 4, bottom: 4 })
  }

  @Builder
  scopePill(label: string, value: string) {
    Text(label)
      .fontSize(FontSize.CAPTION)
      .fontWeight(this.scope === value ? FontWeight.Medium : FontWeight.Regular)
      .fontColor(this.scope === value ? ThemeService.tokens().text : ThemeService.tokens().textSecondary)
      .textAlign(TextAlign.Center)
      .maxLines(1)
      .textOverflow({ overflow: TextOverflow.Ellipsis })
      .constraintSize({ minHeight: 32 })
      .padding({ top: 4, bottom: 4 })
      .layoutWeight(1)
      .borderRadius(16)
      .backgroundColor(this.scope === value ? ThemeService.tokens().surfaceRaised : Color.Transparent)
      .onClick(() => {
        if (this.scope === value) {
          return;
        }
        this.scope = value;
        this.fetch();
      })
  }

  @Builder
  avatar(user: User, size: number) {
    if (this.avatarUrl(user).length > 0) {
      Image(this.avatarUrl(user))
        .width(size)
        .height(size)
        .borderRadius(size / 2)
        .objectFit(ImageFit.Cover)
    } else {
      Text(this.initial(user))
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().text)
        .width(size)
        .height(size)
        .textAlign(TextAlign.Center)
        .borderRadius(size / 2)
        .backgroundColor(ThemeService.tokens().line)
    }
  }

  @Builder
  entryRow(entry: LeaderboardEntry) {
    Row({ space: 12 }) {
      Text(String(entry.rank))
        .fontSize(FontSize.SMALL)
        .fontWeight(entry.rank <= 3 ? FontWeight.Bold : FontWeight.Regular)
        .fontColor(entry.rank <= 3 ? ThemeService.tokens().layer(this.sport) : ThemeService.tokens().textSecondary)
        .width(28)
        .textAlign(TextAlign.Center)
      this.avatar(entry.user, 32)
      Column({ space: 2 }) {
        Text(entry.user.nickname.length > 0 ? entry.user.nickname : '未命名')
          .fontSize(FontSize.BODY)
          .fontColor(ThemeService.tokens().text)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text('短号 ' + entry.user.shortCode)
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Text(Format.area(entry.areaM2))
        .fontSize(FontSize.BODY)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
    }
    .width('100%')
    .constraintSize({ minHeight: 56 })
    .padding({ left: 16, right: 16, top: 6, bottom: 6 })
  }

  @Builder
  failedBar() {
    Row() {
      Text('榜单没有更新，点按重试')
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().text)
      Blank()
      Text('重试')
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
    }
    .width('100%')
    .constraintSize({ minHeight: 40 })
    .padding({ left: 16, right: 16, top: 8, bottom: 8 })
    .backgroundColor(ThemeService.tokens().line)
    .onClick(() => {
      this.fetch();
    })
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()

        Column({ space: 12 }) {
          SportSegmented({
            current: this.sport,
            isEnabled: true,
            onChange: (sport: Sport) => {
              if (sport === this.sport) {
                return;
              }
              this.sport = sport;
              this.fetch();
            }
          })

          Row() {
            this.scopePill(this.cityLabel(), SCOPE_CITY)
            this.scopePill('全国', SCOPE_NATIONAL)
          }
          .width('100%')
          .height(36)
          .padding(2)
          .borderRadius(18)
          .backgroundColor(ThemeService.tokens().line)

          Text(this.scope === SCOPE_CITY ?
            '按当前持有的' + Format.sportName(this.sport) + '领地面积排序' :
            '全国范围内按当前持有的' + Format.sportName(this.sport) + '领地面积排序')
            .fontSize(FontSize.MICRO)
            .fontColor(ThemeService.tokens().textSecondary)
            .width('100%')
            .margin({ top: -4 })
        }
        .width('100%')
        .padding({ left: 16, right: 16, top: 4, bottom: 8 })

        if (this.failed) {
          this.failedBar()
        }

        if (this.entries.length > 0) {
          List() {
            ForEach(this.entries, (entry: LeaderboardEntry) => {
              ListItem() {
                this.entryRow(entry)
              }
            }, (entry: LeaderboardEntry) => entry.user.id + ':' + entry.rank + ':' + entry.areaM2)
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
          .divider({ strokeWidth: 1, color: ThemeService.tokens().line, startMargin: 56, endMargin: 16 })
        } else if (this.loaded && !this.failed) {
          Column() {
            EmptyState({
              message: Copy.emptyLeaderboard(this.sport),
              hint: Copy.emptyLeaderboardHint()
            })
          }
          .width('100%')
          .layoutWeight(1)
        } else {
          Column() {
          }
          .width('100%')
          .layoutWeight(1)
        }

        if (this.me !== null) {
          Column() {
            Divider()
              .color(ThemeService.tokens().line)
              .strokeWidth(1)
            Column() {
              this.entryRow(this.currentMe())
            }
            .width('100%')
            .backgroundColor(Palette.rgba(ThemeService.tokens().layer(this.sport), 0.08))
          }
          .width('100%')
        } else if (this.loaded && !this.failed) {
          Column() {
            Divider()
              .color(ThemeService.tokens().line)
              .strokeWidth(1)
            Text(Copy.leaderboardSelfEmpty())
              .fontSize(FontSize.CAPTION)
              .fontColor(ThemeService.tokens().textSecondary)
              .width('100%')
              .height(48)
              .textAlign(TextAlign.Center)
          }
          .width('100%')
        }
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
