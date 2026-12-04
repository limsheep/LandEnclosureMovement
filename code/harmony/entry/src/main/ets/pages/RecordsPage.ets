import { promptAction } from '@kit.ArkUI';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { Palette } from '../common/Theme';
import { TerritoryResult } from '../common/Types';
import { EmptyState } from '../components/EmptyState';
import { LocalSession, SessionCodec } from '../services/LocalSession';
import { Nav } from '../services/Nav';
import { RecordsService } from '../services/RecordsService';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';

const TAG: string = 'RecordsPage';
const PAGE_SIZE: number = 20;

class RecordGroup {
  label: string = '';
  count: number = 0;
  distanceM: number = 0;
  netGainM2: number = 0;
  items: LocalSession[] = [];
}

/**
 * 记录列表（UX 5.7 / FR-6）。
 * 既是 HomePage 的 Tab 内容，也可能被当作普通页面渲染，因此不使用 NavDestination，
 * 由 HomePage 通过 visible 通知“当前是否在前台”。
 */
@Component
export struct RecordsPage {
  @Prop @Watch('onVisibleChanged') visible: boolean = true;
  @State sessions: LocalSession[] = [];
  @State filtered: LocalSession[] = [];
  @State groups: RecordGroup[] = [];
  @State filter: string = 'all';
  @State loaded: boolean = false;
  @State visibleCount: number = PAGE_SIZE;
  @State refreshing: boolean = false;

  aboutToAppear(): void {
    EventBus.on(Events.SESSIONS, this.onSessionsChanged);
    this.load();
  }

  aboutToDisappear(): void {
    EventBus.off(Events.SESSIONS, this.onSessionsChanged);
  }

  onVisibleChanged(): void {
    if (this.visible) {
      this.load();
    }
  }

  private onSessionsChanged = (payload: string): void => {
    this.load();
  };

  private load(): void {
    const run = async (): Promise<void> => {
      try {
        // 多取一些供筛选与按月汇总；界面仍按 20 条分页。
        const list = await RecordsService.get().list(200);
        this.sessions = list;
        this.applyFilter();
      } catch (error) {
        Logger.error(TAG, 'list failed ' + JSON.stringify(error));
      }
      this.loaded = true;
      this.refreshing = false;
    };
    run();
  }

  private matches(item: LocalSession): boolean {
    if (this.filter === 'all') {
      return true;
    }
    if (this.filter === 'run' || this.filter === 'ride' || this.filter === 'walk') {
      return item.sport === this.filter;
    }
    if (this.filter === 'granted') {
      return item.result === TerritoryResult.Granted;
    }
    if (this.filter === 'pending') {
      return item.pendingSync || item.result === TerritoryResult.Pending ||
        item.result === TerritoryResult.Offline;
    }
    return item.result !== TerritoryResult.Granted && !item.pendingSync;
  }

  private applyFilter(): void {
    const list: LocalSession[] = [];
    for (const item of this.sessions) {
      if (this.matches(item)) {
        list.push(item);
      }
    }
    this.filtered = list;
    this.visibleCount = PAGE_SIZE;
    this.rebuildGroups();
  }

  private monthLabel(ms: number): string {
    const date = new Date(ms);
    return date.getFullYear().toString() + ' 年 ' + (date.getMonth() + 1).toString() + ' 月';
  }

  private rebuildGroups(): void {
    const groups: RecordGroup[] = [];
    const visible = this.filtered.slice(0, this.visibleCount);
    for (const item of visible) {
      const label = this.monthLabel(item.startedAtMs);
      let group: RecordGroup | null = null;
      for (const candidate of groups) {
        if (candidate.label === label) {
          group = candidate;
          break;
        }
      }
      if (group === null) {
        group = new RecordGroup();
        group.label = label;
        groups.push(group);
      }
      group.items.push(item);
      group.count += 1;
      group.distanceM += item.distanceM;
      group.netGainM2 += item.netGainM2;
    }
    this.groups = groups;
  }

  private selectFilter(key: string): void {
    this.filter = key;
    this.applyFilter();
  }

  private loadMore(): void {
    this.visibleCount += PAGE_SIZE;
    this.rebuildGroups();
  }

  private thumbPoints(item: LocalSession): number[][] {
    const points = SessionCodec.decodePoints(item.pointsJson);
    if (points.length < 2) {
      return [];
    }
    let minLat = points[0].lat;
    let maxLat = points[0].lat;
    let minLng = points[0].lng;
    let maxLng = points[0].lng;
    for (const point of points) {
      minLat = Math.min(minLat, point.lat);
      maxLat = Math.max(maxLat, point.lat);
      minLng = Math.min(minLng, point.lng);
      maxLng = Math.max(maxLng, point.lng);
    }
    const spanLat = Math.max(1e-6, maxLat - minLat);
    const spanLng = Math.max(1e-6, maxLng - minLng);
    const scale = 48 / Math.max(spanLat, spanLng);
    const out: number[][] = [];
    for (const point of points) {
      const x = 4 + (point.lng - minLng) * scale;
      const y = 52 - (point.lat - minLat) * scale;
      out.push([x, y]);
    }
    return out;
  }

  private toast(message: string): void {
    try {
      const options: promptAction.ShowToastOptions = { message: message };
      this.getUIContext().getPromptAction().showToast(options);
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  /** 先填参数再压栈（CONTRACTS 13）。 */
  private openDetail(item: LocalSession): void {
    Nav.params.recordId = item.id;
    Nav.push(Nav.RECORD_DETAIL);
  }

  /** 空记录的「去地图」：切 Tab；如果本页是压栈进来的，先清回根页。 */
  private goMap(): void {
    AppStorage.setOrCreate<number>('homeTabIndex', 0);
    if (Nav.canGoBack()) {
      Nav.clearToRoot();
    }
  }

  private confirmDelete(item: LocalSession): void {
    AlertDialog.show({
      title: '删除记录',
      message: Copy.deleteRecord(),
      autoCancel: true,
      alignment: DialogAlignment.Center,
      primaryButton: {
        value: '取消',
        action: () => {
        }
      },
      secondaryButton: {
        value: '删除',
        fontColor: $r('app.color.danger'),
        action: () => {
          this.remove(item);
        }
      }
    });
  }

  private remove(item: LocalSession): void {
    const run = async (): Promise<void> => {
      try {
        await RecordsService.get().delete(item.id);
      } catch (error) {
        Logger.error(TAG, 'delete failed ' + JSON.stringify(error));
        this.toast('删除没有完成，请稍后重试');
        return;
      }
      this.load();
    };
    run();
  }

  /** startedAtMs 转 ISO，交给 Format.recordTime。 */
  private startedIso(item: LocalSession): string {
    if (item.startedAtMs <= 0) {
      return '';
    }
    try {
      return new Date(item.startedAtMs).toISOString();
    } catch (error) {
      return '';
    }
  }

  @Builder
  pageTitle() {
    Row() {
      Text('记录')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
      Blank()
    }
    .width('100%')
    .height(52)
    .padding({ left: 16, right: 16 })
  }

  @Builder
  thumbnail(item: LocalSession) {
    Stack({ alignContent: Alignment.Center }) {
      if (this.thumbPoints(item).length >= 2) {
        Polyline({ width: 52, height: 52 })
          .points(this.thumbPoints(item))
          .stroke(Palette.layer(item.sport))
          .strokeWidth(2)
          .fill(Color.Transparent)
      } else {
        Circle({ width: 8, height: 8 })
          .fill(Palette.layer(item.sport))
      }
    }
    .width(56)
    .height(56)
    .borderRadius(10)
    .backgroundColor('#F0ECE3')
    .borderWidth(1)
    .borderColor($r('app.color.line'))
    .clip(true)
  }

  @Builder
  filterChip(key: string, label: string) {
    Text(label)
      .fontSize(12)
      .fontColor(this.filter === key ? Palette.WHITE : $r('app.color.ink_secondary'))
      .height(30)
      .padding({ left: 12, right: 12 })
      .borderRadius(15)
      .backgroundColor(this.filter === key ? Palette.INK : $r('app.color.sheet'))
      .onClick(() => {
        this.selectFilter(key);
      })
  }

  @Builder
  recordCell(item: LocalSession) {
    Row({ space: 12 }) {
      this.thumbnail(item)
      Column({ space: 4 }) {
        Row() {
          Text(Format.sportName(item.sport))
            .fontSize(16)
            .fontColor($r('app.color.ink'))
          Blank()
          Text(Format.recordTime(this.startedIso(item)))
            .fontSize(13)
            .fontColor($r('app.color.ink_secondary'))
        }
        .width('100%')

        Text(Format.distance(item.distanceM) + ' · ' + Format.durationShort(item.durationS))
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))

        if (item.pendingSync) {
          Text('领地待确认')
            .fontSize(13)
            .fontColor($r('app.color.pending'))
        } else if (item.result === TerritoryResult.Granted) {
          Text('已圈地  ' + Format.signedArea(item.netGainM2))
            .fontSize(13)
            .fontColor(Palette.layer(item.sport))
        } else {
          Text(Format.resultShort(item.result))
            .fontSize(13)
            .fontColor($r('app.color.ink_secondary'))
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
    .backgroundColor($r('app.color.paper'))
    .onClick(() => {
      this.openDetail(item);
    })
  }

  @Builder
  deleteAction(item: LocalSession) {
    Row() {
      Text('删除')
        .fontSize(15)
        .fontColor(Palette.WHITE)
        .textAlign(TextAlign.Center)
        .width(72)
        .height('100%')
        .borderRadius(8)
        .backgroundColor($r('app.color.danger'))
        .onClick(() => {
          this.confirmDelete(item);
        })
    }
    .height('100%')
    .padding({ left: 8, right: 16, top: 8, bottom: 8 })
  }

  @Builder
  groupHeader(group: RecordGroup) {
    Row() {
      Text(group.label)
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.ink'))
      Blank()
      Text(group.count.toString() + ' 次 · ' + Format.distance(group.distanceM))
        .fontSize(11)
        .fontColor($r('app.color.ink_secondary'))
    }
    .width('100%')
    .height(38)
    .padding({ left: 16, right: 16 })
    .backgroundColor($r('app.color.paper'))
  }

  build() {
    Column() {
      this.pageTitle()

      Scroll() {
        Row({ space: 8 }) {
          this.filterChip('all', '全部')
          this.filterChip('run', '跑步')
          this.filterChip('ride', '骑行')
          this.filterChip('walk', '步行')
          this.filterChip('granted', '已圈地')
          this.filterChip('pending', '待确认')
          this.filterChip('other', '未发放')
        }
        .padding({ left: 16, right: 16, bottom: 10 })
      }
      .scrollable(ScrollDirection.Horizontal)
      .scrollBar(BarState.Off)
      .width('100%')

      if (this.groups.length > 0) {
        Scroll() {
          Column() {
            ForEach(this.groups, (group: RecordGroup) => {
              this.groupHeader(group)
              ForEach(group.items, (item: LocalSession) => {
                this.recordCell(item)
                Divider()
                  .color($r('app.color.line'))
                  .strokeWidth(1)
                  .margin({ left: 84, right: 16 })
              }, (item: LocalSession) => item.id + ':' + item.result + ':' + (item.pendingSync ? 'p' : 'd'))
            }, (group: RecordGroup) => group.label)

            if (this.visibleCount < this.filtered.length) {
              Text('加载更多')
                .fontSize(14)
                .fontColor($r('app.color.ink'))
                .width('100%')
                .height(48)
                .textAlign(TextAlign.Center)
                .onClick(() => {
                  this.loadMore();
                })
            }
          }
          .width('100%')
          .padding({ bottom: 24 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
      } else if (this.loaded) {
        Column() {
          EmptyState({
            message: Copy.emptyRecords(),
            actionLabel: '去地图',
            onAction: () => {
              this.goMap();
            }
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
    .backgroundColor($r('app.color.paper'))
  }
}