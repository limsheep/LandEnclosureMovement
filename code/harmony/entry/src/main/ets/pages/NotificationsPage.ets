import { promptAction } from '@kit.ArkUI';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { FontSize, Palette } from '../common/Theme';
import { Geometry, NotificationItem, Sport } from '../common/Types';
import { EmptyState } from '../components/EmptyState';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'NotificationsPage';
const FETCH_LIMIT: number = 50;

class NotificationGroup {
  label: string = '';
  items: NotificationItem[] = [];
}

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
  @State groups: NotificationGroup[] = [];
  @State loaded: boolean = false;
  @State failed: boolean = false;
  @StorageLink('settings.notifyRetake') notifyRetake: boolean = true;
  @StorageLink('settings.notifySeason') notifySeason: boolean = true;
  @StorageLink('settings.notifyBounty') notifyBounty: boolean = true;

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
        // 服务端已按时间倒序；这里再排一次，保证「新通知在最上面」不被任何合并顺序打乱。
        const sorted: NotificationItem[] = response.notifications.slice();
        sorted.sort((a: NotificationItem, b: NotificationItem): number => {
          if (a.occurredAt === b.occurredAt) {
            return 0;
          }
          return a.occurredAt < b.occurredAt ? 1 : -1;
        });
        this.items = this.applySettings(sorted);
        this.groups = this.groupByDay(this.items);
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

  private applySettings(list: NotificationItem[]): NotificationItem[] {
    const out: NotificationItem[] = [];
    for (const item of list) {
      if ((item.event === 'retake' || item.event === 'reclaim') && !this.notifyRetake) {
        continue;
      }
      if (item.event === 'season' && !this.notifySeason) {
        continue;
      }
      if (item.event === 'bounty' && !this.notifyBounty) {
        continue;
      }
      out.push(item);
    }
    return out;
  }

  private dayLabel(iso: string): string {
    const time = Date.parse(iso);
    if (!Number.isFinite(time)) {
      return '更早';
    }
    const date = new Date(time);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (time >= start) {
      return '今天';
    }
    if (time >= start - 24 * 60 * 60 * 1000) {
      return '昨天';
    }
    return (date.getMonth() + 1).toString() + ' 月 ' + date.getDate().toString() + ' 日';
  }

  private groupByDay(list: NotificationItem[]): NotificationGroup[] {
    const groups: NotificationGroup[] = [];
    for (const item of list) {
      const label = this.dayLabel(item.occurredAt);
      let group: NotificationGroup | null = null;
      for (const candidate of groups) {
        if (candidate.label === label) {
          group = candidate;
          break;
        }
      }
      if (group === null) {
        group = new NotificationGroup();
        group.label = label;
        groups.push(group);
      }
      group.items.push(item);
    }
    return groups;
  }

  private lostDaysLeft(item: NotificationItem): number {
    if (item.event !== 'whole_lost' && item.event !== 'partial_lost') {
      return -1;
    }
    const start = Date.parse(item.occurredAt);
    if (!Number.isFinite(start)) {
      return -1;
    }
    const left = Math.ceil((start + 7 * 24 * 60 * 60 * 1000 - Date.now()) /
      (24 * 60 * 60 * 1000));
    return Math.max(0, left);
  }

  private markAllRead(): void {
    const run = async (): Promise<void> => {
      try {
        await ApiClient.get().readAllNotifications();
      } catch (error) {
        Logger.warn(TAG, 'read all failed ' + JSON.stringify(error));
        this.toast('没有全部标记，请稍后再试');
        return;
      }
      for (const item of this.items) {
        item.read = true;
      }
      this.items = this.items.slice();
      this.groups = this.groupByDay(this.items);
      AppStore.get().setUnread(0);
    };
    run();
  }

  private bodyOf(item: NotificationItem): string {
    if (item.event === 'reclaim') {
      return '你夺回了 ' + Format.area(item.areaM2) + ' 领地';
    }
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
      BackButton()
      Text('通知')
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .margin({ left: 4 })
      Blank()
      if (AppStore.get().unreadNotifications > 0) {
        Text('全部已读')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .height(40)
          .padding({ left: 8, right: 8 })
          .onClick(() => {
            this.markAllRead();
          })
      }
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  noticeRow(item: NotificationItem) {
    Row({ space: 12 }) {
      Circle({ width: 8, height: 8 })
        .fill(item.read ? Color.Transparent : ThemeService.tokens().layer(item.sport))
        .stroke(item.read ? ThemeService.tokens().textSecondary : ThemeService.tokens().layer(item.sport))
        .strokeWidth(1)
        .margin({ top: 6 })
      Column({ space: 4 }) {
        Text(this.bodyOf(item))
          .fontSize(FontSize.SMALL)
          .fontWeight(item.read ? FontWeight.Regular : FontWeight.Medium)
          .fontColor(ThemeService.tokens().text)
          .width('100%')
        Text(Format.recordTime(item.occurredAt))
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
        if (this.lostDaysLeft(item) >= 0) {
          Text('剩 ' + this.lostDaysLeft(item).toString() + ' 天可夺回 · 去看看')
            .fontSize(FontSize.MICRO)
            .fontColor(ThemeService.tokens().accent)
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: 16, right: 16, top: 14, bottom: 14 })
    .backgroundColor(ThemeService.tokens().canvas)
    .onClick(() => {
      this.open(item);
    })
  }

  @Builder
  failedBar() {
    Row() {
      Text('通知没有更新，点按重试')
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().text)
      Blank()
      Text('重试')
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
    }
    .width('100%')
    .height(40)
    .padding({ left: 16, right: 16 })
    .backgroundColor(ThemeService.tokens().line)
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
          Scroll() {
            Column() {
              ForEach(this.groups, (group: NotificationGroup) => {
                Text(group.label)
                  .fontSize(FontSize.CAPTION)
                  .fontColor(ThemeService.tokens().textSecondary)
                  .width('100%')
                  .padding({ left: 16, top: 16, bottom: 6 })
                ForEach(group.items, (item: NotificationItem) => {
                  this.noticeRow(item)
                  Divider()
                    .color(ThemeService.tokens().line)
                    .strokeWidth(1)
                    .margin({ left: 36, right: 16 })
                }, (item: NotificationItem) => item.id + (item.read ? ':r' : ':u'))
              }, (group: NotificationGroup) => group.label)
            }
            .width('100%')
            .padding({ bottom: 24 })
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
        } else if (this.loaded && !this.failed) {
          Column() {
            EmptyState({
              message: Copy.emptyNotifications(),
              hint: Copy.emptyNotificationsHint()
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
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
