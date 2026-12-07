import { promptAction } from '@kit.ArkUI';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { FontSize, ThemeTokens } from '../common/Theme';
import { Space22 as Space } from '../common/DesignTokens';
import { TerritoryResult } from '../common/Types';
import { EmptyState } from '../components/EmptyState';
import { SkeletonList } from '../components/SkeletonList';
import { LocalSession, SessionCodec } from '../services/LocalSession';
import { Nav } from '../services/Nav';
import { RecordsService } from '../services/RecordsService';
import { AppText } from '../components/AppText';
import { ThemeService } from '../services/ThemeService';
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
  /** 没走成圈的短记录，默认收起，避免真实记录被挤到第二屏。 */
  hidden: LocalSession[] = [];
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
  @State loadFailed: boolean = false;
  @State visibleCount: number = PAGE_SIZE;
  /** 已经被展开的「没走成圈」分组（按月标签）。 */
  @State expandedGroups: string[] = [];
  @State refreshing: boolean = false;
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  aboutToAppear(): void {
    EventBus.on(Events.SESSIONS, this.onSessionsChanged);
    this.load();
    this.syncCloud();
  }

  aboutToDisappear(): void {
    EventBus.off(Events.SESSIONS, this.onSessionsChanged);
  }

  onVisibleChanged(): void {
    if (this.visible) {
      this.load();
      this.syncCloud();
    }
  }

  private onSessionsChanged = (payload: string): void => {
    this.load();
  };

  /** 先用本机记录渲染；运动刚结束时它已经落盘，不用等云端。 */
  private load(): void {
    const run = async (): Promise<void> => {
      this.loadFailed = false;
      try {
        // 多取一些供筛选与按月汇总；界面仍按 20 条分页。
        const list = await RecordsService.get().listLocal(200);
        this.sessions = list;
        this.applyFilter();
      } catch (error) {
        Logger.error(TAG, 'list failed ' + JSON.stringify(error));
        this.loadFailed = true;
      }
      this.loaded = true;
      this.refreshing = false;
    };
    run();
  }

  /** 后台补云端记录（换机/重装）；补到新记录时 syncCloud 会发 SESSIONS，页面再读一次本机。 */
  private syncCloud(): void {
    const run = async (): Promise<void> => {
      try {
        await RecordsService.get().syncCloud(200);
      } catch (error) {
        Logger.warn(TAG, 'syncCloud failed ' + JSON.stringify(error));
      }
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
      if (this.isFiller(item)) {
        group.hidden.push(item);
      } else {
        group.items.push(item);
      }
      group.count += 1;
      group.distanceM += item.distanceM;
      group.netGainM2 += item.netGainM2;
    }
    this.groups = groups;
  }

  /**
   * 「没走成圈」：距离太短或几乎没动，又没拿到领地。
   *
   * 之前这类记录和真实记录平铺混排，一次试跑就能刷出一屏 0 m 记录，
   * 真正的圈子被挤到下面。这里只在“全部/未发放”视图里折叠，
   * 用户主动点「已圈地」「待确认」时不受影响。
   */
  private isFiller(item: LocalSession): boolean {
    if (item.result === TerritoryResult.Granted) {
      return false;
    }
    return item.distanceM < 100 || item.durationS < 30;
  }

  private isExpanded(label: string): boolean {
    return this.expandedGroups.indexOf(label) >= 0;
  }

  private toggleGroup(label: string): void {
    const next: string[] = [];
    let found = false;
    for (const key of this.expandedGroups) {
      if (key === label) {
        found = true;
      } else {
        next.push(key);
      }
    }
    if (!found) {
      next.push(label);
    }
    this.expandedGroups = next;
  }

  /**
   * 分组键必须带上筛选条件与组内容。
   *
   * ArkUI 的 ForEach 在非首次渲染时按 key 复用组件：key 已存在就直接渲染旧组件，
   * 不会重新执行 itemGenerator。之前只用月份做 key，切换「跑步/骑行/步行」后
   * 月份没变，整组（组头 + 组内列表）被原样复用，界面看起来“点了没反应”；
   * 「加载更多」和结算后结果刷新也是同一个原因。这里把筛选条件、组内数字和
   * 每条记录的 id/结果都编进 key，内容一变 key 就变，组件才会重建。
   */
  private groupKey(group: RecordGroup): string {
    let items = '';
    for (const item of group.items) {
      items += item.id + ':' + item.result + ':' + (item.pendingSync ? 'p' : 'd') + ';';
    }
    let hidden = '';
    for (const item of group.hidden) {
      hidden += item.id + ';';
    }
    return this.filter + '|' + group.label + '|' + group.count.toString() +
      '|' + Math.round(group.distanceM).toString() +
      '|' + Math.round(group.netGainM2).toString() + '|' + items +
      '|h:' + hidden + '|e:' + (this.isExpanded(group.label) ? '1' : '0');
  }

  private selectFilter(key: string): void {
    if (this.filter === key) {
      return;
    }
    this.filter = key;
    this.applyFilter();
  }

  private loadMore(): void {
    this.visibleCount += PAGE_SIZE;
    this.rebuildGroups();
  }

  /**
   * 缩略图折线：本机记录用完整点列；云端记录（换机后）没有点列，
   * 用服务端在列表里下发的 preview，否则缩略图只剩一个点。
   */
  private thumbPoints(item: LocalSession): number[][] {
    const points = SessionCodec.decodePoints(item.pointsJson);
    const lngLat: number[][] = [];
    if (points.length >= 2) {
      for (const point of points) {
        lngLat.push([point.lng, point.lat]);
      }
    } else {
      const preview = this.decodePreview(item.previewJson);
      for (const pair of preview) {
        lngLat.push([pair[0], pair[1]]);
      }
    }
    if (lngLat.length < 2) {
      return [];
    }
    let minLat = lngLat[0][1];
    let maxLat = lngLat[0][1];
    let minLng = lngLat[0][0];
    let maxLng = lngLat[0][0];
    for (const pair of lngLat) {
      minLat = Math.min(minLat, pair[1]);
      maxLat = Math.max(maxLat, pair[1]);
      minLng = Math.min(minLng, pair[0]);
      maxLng = Math.max(maxLng, pair[0]);
    }
    const spanLat = Math.max(1e-6, maxLat - minLat);
    const spanLng = Math.max(1e-6, maxLng - minLng);
    const scale = 48 / Math.max(spanLat, spanLng);
    const out: number[][] = [];
    for (const pair of lngLat) {
      const x = 4 + (pair[0] - minLng) * scale;
      const y = 52 - (pair[1] - minLat) * scale;
      out.push([x, y]);
    }
    return out;
  }

  private decodePreview(json: string): number[][] {
    if (json.length === 0) {
      return [];
    }
    try {
      const list = JSON.parse(json) as number[][];
      return list === null ? [] : list;
    } catch (error) {
      return [];
    }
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
        fontColor: this.tokens().danger,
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
      AppText({ text: '记录', role: 'h2', color: this.tokens().text })
      Blank()
    }
    .width('100%')
    .constraintSize({ minHeight: 52 })
    .padding({ left: 16, right: 16, top: 4, bottom: 4 })
  }

  @Builder
  thumbnail(item: LocalSession) {
    Stack({ alignContent: Alignment.Center }) {
      if (this.thumbPoints(item).length >= 2) {
        Polyline({ width: 52, height: 52 })
          .points(this.thumbPoints(item))
          .stroke(ThemeService.tokens().layer(item.sport))
          .strokeWidth(2)
          .fill(Color.Transparent)
      } else {
        Circle({ width: 8, height: 8 })
          .fill(ThemeService.tokens().layer(item.sport))
      }
    }
    .width(56)
    .height(56)
    .borderRadius(10)
    .backgroundColor(ThemeService.tokens().surfaceSunken)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .clip(true)
  }

  @Builder
  filterChip(key: string, label: string) {
    AppText({ text: label, role: 'caption', color: this.filter === key ? this.tokens().canvas : this.tokens().textSecondary })
      .constraintSize({ minHeight: 30 })
      .padding({ left: 12, right: 12, top: 4, bottom: 4 })
      .borderRadius(15)
      .backgroundColor(this.filter === key ? ThemeService.tokens().text : this.tokens().overlay)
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
          AppText({ text: Format.sportName(item.sport), role: 'body', color: this.tokens().text })
          Blank()
          AppText({ text: Format.recordTime(this.startedIso(item)), role: 'caption', color: this.tokens().textSecondary })
        }
        .width('100%')

        AppText({ text: Format.distance(item.distanceM) + ' · ' + Format.durationShort(item.durationS), role: 'bodySmall', color: this.tokens().textSecondary })

        if (item.pendingSync) {
          Text('领地待确认')
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().accent)
        } else if (item.result === TerritoryResult.Granted) {
          Text('已圈地  ' + Format.signedArea(item.netGainM2))
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().layer(item.sport))
        } else {
          Text(Format.resultShort(item.result))
            .fontSize(FontSize.CAPTION)
            .fontColor(this.tokens().textSecondary)
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
    .backgroundColor(this.tokens().surface)
    .onClick(() => {
      this.openDetail(item);
    })
  }

  @Builder
  deleteAction(item: LocalSession) {
    Row() {
      Text('删除')
        .fontSize(FontSize.SMALL)
        .fontColor(ThemeService.tokens().onRun)
        .textAlign(TextAlign.Center)
        .width(72)
        .height('100%')
        .borderRadius(8)
        .backgroundColor(this.tokens().danger)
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
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.tokens().text)
      Blank()
      Text(this.filter === 'granted' ?
        group.count.toString() + ' 块 · ' + Format.area(group.netGainM2) :
        group.count.toString() + ' 次 · ' + Format.distance(group.distanceM))
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().textSecondary)
        .margin({ left: Space.S })
    }
    .width('100%')
    .constraintSize({ minHeight: 38 })
    .padding({ left: 16, right: 16, top: 6, bottom: 6 })
    .backgroundColor(this.tokens().surface)
  }

  @Builder
  hiddenToggle(group: RecordGroup) {
    Row({ space: 8 }) {
      AppText({ text: Copy.hiddenRecords(group.hidden.length), role: 'caption', color: this.tokens().textSecondary })
      Blank()
      AppText({
        text: this.isExpanded(group.label) ? Copy.hiddenRecordsCollapse() : Copy.hiddenRecordsExpand(),
        role: 'caption',
        color: this.tokens().text
      })
    }
    .width('100%')
    .constraintSize({ minHeight: 44 })
    .padding({ left: 16, right: 16, top: 8, bottom: 8 })
    .backgroundColor(this.tokens().surfaceSunken)
    .onClick(() => {
      this.toggleGroup(group.label);
    })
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
                  .color(this.tokens().line)
                  .strokeWidth(1)
                  .margin({ left: 84, right: 16 })
              }, (item: LocalSession) => item.id + ':' + item.result + ':' + (item.pendingSync ? 'p' : 'd'))

              if (group.hidden.length > 0) {
                this.hiddenToggle(group)
                if (this.isExpanded(group.label)) {
                  ForEach(group.hidden, (item: LocalSession) => {
                    this.recordCell(item)
                    Divider()
                      .color(this.tokens().line)
                      .strokeWidth(1)
                      .margin({ left: 84, right: 16 })
                  }, (item: LocalSession) => 'hid:' + item.id + ':' + item.result + ':' + (item.pendingSync ? 'p' : 'd'))
                }
              }
            }, (group: RecordGroup) => this.groupKey(group))

            if (this.visibleCount < this.filtered.length) {
              Text('加载更多')
                .fontSize(FontSize.SMALL)
                .fontColor(this.tokens().text)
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
          if (this.loadFailed) {
            EmptyState({
              message: '记录没有读出来，请再试一次',
              actionLabel: '重试',
              onAction: () => {
                this.load();
              }
            })
          } else {
            EmptyState({
              message: Copy.emptyRecords(),
              actionLabel: '去地图',
              onAction: () => {
                this.goMap();
              }
            })
          }
        }
        .width('100%')
        .layoutWeight(1)
      } else {
        Column() {
          SkeletonList({ rows: 5, rowHeight: 72 })
        }
        .width('100%')
        .layoutWeight(1)
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(this.tokens().canvas)
  }
}
