import { promptAction } from '@kit.ArkUI';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { Palette } from '../common/Theme';
import { Geometry, NotificationItem, Sport } from '../common/Types';
import { EmptyState } from '../components/EmptyState';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';

const TAG: string = 'NotificationsPage';
const FETCH_LIMIT: number = 50;

/**
 * 通知（UX 5.11 / FR-8）。点一条标记已读，然后回地图并框住相关范围。
 *
 * 跨页面的落点约定（MapPage / HomePage 由其他人实现）：
 * 1. AppStore.focusGeometry 放一个矩形，MapPage.applyFocus 会 frame 后清空；
 *    同时 emit 一次 Events.TERRITORIES，让已经停在地图 Tab 的 MapPage 也收到。
 * 2. AppStorage.focusSport('run'|'ride'|'walk') 与 focusBbox([minLng,minLat,maxLng,maxLat])
 *    给 MapPage 切层与更精确的落点；没有 bbox 时删除 focusBbox。
 * 3. AppStorage.homeTabIndex = 0 由 HomePage 监听后切到地图 Tab。
 */
@Component
export struct NotificationsPage {
  @State items: NotificationItem[] = [];
  @State loaded: boolean = false;
  @State failed: boolean = false;

  aboutToAppear(): void {
    EventBus.on(Events.NOTIFICATIONS, this.onNotificationsChanged);
    this.load();
  }

  aboutToDisappear(): void {
    EventBus.off(Events.NOTIFICATIONS, this.onNotificationsChanged);
  }

  /** setUnread 会发 'unread'，不能让本页自己再拉一次。 */
  private onNotificationsChanged = (payload: string): void => {
    if (payload === 'unread') {
      return;
    }
    this.load();
  };

  private load(): void {
    const run = async (): Promise<void> => {
      try {
        const response = await ApiClient.get().notifications(FETCH_LIMIT);
        this.items = response.notifications;
        this.failed = false;
        AppStore.get().setUnread(response.unread);
      } catch (error) {
        Logger.warn(TAG, 'notifications failed ' + JSON.stringify(error));
        this.failed = true;
      }
      this.loaded = true;
    };
    run();
  }

  private bodyOf(item: NotificationItem): string {
    if (item.event === 'whole_lost') {
      return Copy.lostWhole(item.counterPartyNickname, item.areaM2, item.sport);
    }
    return Copy.lostPartial(item.counterPartyNickname, item.areaM2, item.sport);
  }

  private sportValue(sport: Sport): string {
    if (sport === Sport.Ride) {
      return 'ride';
    }
    if (sport === Sport.Walk) {
      return 'walk';
    }
    return 'run';
  }

  /** bbox 转成一个矩形 MultiPolygon，供地图直接框住。 */
  private rectangleOf(box: number[]): Geometry {
    const ring: number[][] = [];
    ring.push([box[0], box[1]]);
    ring.push([box[2], box[1]]);
    ring.push([box[2], box[3]]);
    ring.push([box[0], box[3]]);
    ring.push([box[0], box[1]]);
    const geometry = new Geometry();
    geometry.type = 'MultiPolygon';
    geometry.coordinates = [[ring]];
    return geometry;
  }

  private toast(message: string): void {
    try {
      const options: promptAction.ShowToastOptions = { message: message };
      this.getUIContext().getPromptAction().showToast(options);
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  private open(item: NotificationItem): void {
    const run = async (): Promise<void> => {
      if (!item.read) {
        try {
          await ApiClient.get().readNotification(item.id);
        } catch (error) {
          Logger.warn(TAG, 'read notification failed ' + JSON.stringify(error));
        }
        item.read = true;
        this.items = this.items.slice();
        const left = AppStore.get().unreadNotifications - 1;
        AppStore.get().setUnread(left > 0 ? left : 0);
      }

      const store = AppStore.get();
      AppStorage.setOrCreate<string>('focusSport', this.sportValue(item.sport));
      const box: number[] | null = item.bbox;
      if (box !== null && box.length === 4) {
        AppStorage.setOrCreate<number[]>('focusBbox', box);
        store.focusGeometry = this.rectangleOf(box);
        // MapPage 已经在地图 Tab 时不会收到 visible 变化，用同一条事件让它框一次。
        EventBus.emit(Events.TERRITORIES, 'focus');
      } else {
        // 清掉上一条留下的范围，避免地图框到无关的位置。
        AppStorage.delete('focusBbox');
        this.toast(Copy.territoryGone());
      }
      Nav.clearToRoot();
      AppStorage.setOrCreate<number>('homeTabIndex', 0);
    };
    run();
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
      Text('通知')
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
  noticeRow(item: NotificationItem) {
    Row({ space: 12 }) {
      Circle({ width: 8, height: 8 })
        .fill(item.read ? Color.Transparent : Palette.layer(item.sport))
        .stroke(item.read ? $r('app.color.ink_secondary') : Palette.layer(item.sport))
        .strokeWidth(1)
        .margin({ top: 6 })
      Column({ space: 4 }) {
        Text(this.bodyOf(item))
          .fontSize(15)
          .fontWeight(item.read ? FontWeight.Regular : FontWeight.Medium)
          .fontColor($r('app.color.ink'))
          .width('100%')
        Text(Format.recordTime(item.occurredAt))
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: 16, right: 16, top: 14, bottom: 14 })
    .backgroundColor($r('app.color.paper'))
    .onClick(() => {
      this.open(item);
    })
  }

  @Builder
  failedBar() {
    Row() {
      Text('通知没有更新，点按重试')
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
      this.load();
    })
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()

        if (this.failed) {
          this.failedBar()
        }

        if (this.items.length > 0) {
          List() {
            ForEach(this.items, (item: NotificationItem) => {
              ListItem() {
                this.noticeRow(item)
              }
            }, (item: NotificationItem) => item.id + (item.read ? ':r' : ':u'))
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
          .divider({ strokeWidth: 1, color: $r('app.color.line'), startMargin: 36, endMargin: 16 })
        } else if (this.loaded && !this.failed) {
          Column() {
            EmptyState({
              message: Copy.emptyNotifications()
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
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
  }
}
