import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { Palette } from '../common/Theme';
import { LeaderboardEntry, LeaderboardResponse, Sport, User } from '../common/Types';
import { EmptyState } from '../components/EmptyState';
import { SportSegmented } from '../components/SportSegmented';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';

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
      Text('‹')
        .fontSize(26)
        .fontColor($r('app.color.ink'))
        .width(40)
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          Nav.pop();
        })
      Text('排行榜')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  scopePill(label: string, value: string) {
    Text(label)
      .fontSize(13)
      .fontWeight(this.scope === value ? FontWeight.Medium : FontWeight.Regular)
      .fontColor(this.scope === value ? Palette.onLayer(this.sport) : $r('app.color.ink_secondary'))
      .textAlign(TextAlign.Center)
      .maxLines(1)
      .textOverflow({ overflow: TextOverflow.Ellipsis })
      .height(32)
      .layoutWeight(1)
      .borderRadius(16)
      .backgroundColor(this.scope === value ? Palette.layer(this.sport) : Color.Transparent)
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
        .fontSize(13)
        .fontColor($r('app.color.ink'))
        .width(size)
        .height(size)
        .textAlign(TextAlign.Center)
        .borderRadius(size / 2)
        .backgroundColor($r('app.color.line'))
    }
  }

  @Builder
  entryRow(entry: LeaderboardEntry) {
    Row({ space: 12 }) {
      Text(String(entry.rank))
        .fontSize(14)
        .fontWeight(entry.rank <= 3 ? FontWeight.Bold : FontWeight.Regular)
        .fontColor(entry.rank <= 3 ? Palette.layer(this.sport) : $r('app.color.ink_secondary'))
        .width(28)
        .textAlign(TextAlign.Center)
      this.avatar(entry.user, 32)
      Column({ space: 2 }) {
        Text(entry.user.nickname.length > 0 ? entry.user.nickname : '未命名')
          .fontSize(16)
          .fontColor($r('app.color.ink'))
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text('短号 ' + entry.user.shortCode)
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Text(Format.area(entry.areaM2))
        .fontSize(16)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
    }
    .width('100%')
    .height(56)
    .padding({ left: 16, right: 16 })
  }

  @Builder
  failedBar() {
    Row() {
      Text('榜单没有更新，点按重试')
        .fontSize(13)
        .fontColor($r('app.color.ink'))
      Blank()
      Text('重试')
        .fontSize(13)
        .fontColor($r('app.color.ink_secondary'))
    }
    .width('100%')
    .height(40)
    .padding({ left: 16, right: 16 })
    .backgroundColor($r('app.color.line'))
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
          .backgroundColor($r('app.color.line'))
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
          .divider({ strokeWidth: 1, color: $r('app.color.line'), startMargin: 56, endMargin: 16 })
        } else if (this.loaded && !this.failed) {
          Column() {
            EmptyState({
              message: Copy.emptyLeaderboard(this.sport)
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
              .color($r('app.color.line'))
              .strokeWidth(1)
            Column() {
              this.entryRow(this.currentMe())
            }
            .width('100%')
            .backgroundColor(Palette.rgba(Palette.layer(this.sport), 0.08))
          }
          .width('100%')
        } else if (this.loaded && !this.failed) {
          Column() {
            Divider()
              .color($r('app.color.line'))
              .strokeWidth(1)
            Text(Copy.leaderboardSelfEmpty())
              .fontSize(13)
              .fontColor($r('app.color.ink_secondary'))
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
    .backgroundColor($r('app.color.paper'))
  }
}
