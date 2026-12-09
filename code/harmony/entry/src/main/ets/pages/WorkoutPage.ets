import { AppConfig } from '../services/Config';
import { ActiveWorkout, AppStore } from '../services/AppStore';
import { LocationService } from '../services/LocationService';
import { Nav, NavParams } from '../services/Nav';
import { Tracker } from '../services/Tracker';
import { SyncService } from '../services/SyncService';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { Geo } from '../common/Geo';
import { FontSize, Metrics as Metric, Palette, Space } from '../common/Theme';
import { sportConfig } from '../common/SportConfig';
import { Sport } from '../common/Types';
import { Events, EventBus } from '../utils/EventBus';
import { Logger } from '../utils/Logger';
import { MapBridge, MapCanvas } from '../components/MapCanvas';
import { PrimaryButton } from '../components/PrimaryButton';
import { AppIcon } from '../components/AppIcon';
import { AppText } from '../components/AppText';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'WorkoutPage';

function cloneActive(src: ActiveWorkout): ActiveWorkout {
  const out = new ActiveWorkout();
  out.sessionId = src.sessionId;
  out.sport = src.sport;
  out.startedAtMs = src.startedAtMs;
  out.status = src.status;
  out.distanceM = src.distanceM;
  out.durationS = src.durationS;
  out.movingDurationS = src.movingDurationS;
  out.pointCount = src.pointCount;
  out.previewAreaM2 = src.previewAreaM2;
  out.canClose = src.canClose;
  out.needCloserM = src.needCloserM;
  out.signalWeak = src.signalWeak;
  out.autoPaused = src.autoPaused;
  out.lastLat = src.lastLat;
  out.lastLng = src.lastLng;
  out.hasFix = src.hasFix;
  out.closeButSmall = src.closeButSmall;
  return out;
}

/**
 * 运动中（全屏 NavDestination）。地图跟随当前位置并画本次轨迹。
 * 「收起」只 pop，不暂停；结束前弹确认。
 */
@Component
export struct WorkoutPage {
  @State snap: ActiveWorkout = new ActiveWorkout();
  @State following: boolean = true;
  /** 没网时显示的提示条。轨迹照常记录，联网后自动补结算。 */
  @State offline: boolean = false;
  /** 后台长时任务没起来：息屏会被系统挂起，直接告诉用户。 */
  @State backgroundLimited: boolean = false;

  private sport: Sport = Sport.Run;
  private mapLat: number = AppConfig.DEFAULT_LAT;
  private mapLng: number = AppConfig.DEFAULT_LNG;
  private bridge: MapBridge | null = null;
  private timerId: number = -1;
  private alive: boolean = true;
  private lastDrawMs: number = 0;
  private lastDrawPointCount: number = -1;
  private lastPreviewKey: string = '';
  private lastFollowLat: number = 0;
  private lastFollowLng: number = 0;

  aboutToAppear(): void {
    const store = AppStore.get();
    const active = store.active;
    if (active !== null) {
      this.sport = active.sport;
      if (active.hasFix) {
        this.mapLat = active.lastLat;
        this.mapLng = active.lastLng;
      }
    }
    if (this.mapLat === AppConfig.DEFAULT_LAT && this.mapLng === AppConfig.DEFAULT_LNG) {
      // 刚开始运动时还没有第一个点，用最近一次定位做地图初始中心，避免先落在杭州。
      const known = LocationService.get().lastKnownFix();
      if (known !== null && LocationService.isUsableFix(known)) {
        this.mapLat = known.lat;
        this.mapLng = known.lng;
      }
    }
    this.readSnapshot();
    this.offline = !SyncService.get().isOnline();
    this.backgroundLimited = Tracker.get().isBackgroundLimited();
    EventBus.on(Events.WORKOUT, this.onWorkoutChanged);
    EventBus.on(Events.NETWORK, this.onNetworkChanged);
    this.startTimer();
  }

  aboutToDisappear(): void {
    this.alive = false;
    this.stopTimer();
    EventBus.off(Events.WORKOUT, this.onWorkoutChanged);
    EventBus.off(Events.NETWORK, this.onNetworkChanged);
    this.bridge = null;
  }

  private onNetworkChanged = (payload: string): void => {
    this.offline = payload !== 'online';
  };

  private onWorkoutChanged = (payload: string): void => {
    this.readSnapshot();
    this.backgroundLimited = Tracker.get().isBackgroundLimited();
  };

  /** 提示条上的「开启」：重新申请后台定位权限并尝试起长时任务。 */
  private retryBackgroundTask(): void {
    Tracker.get().ensureContinuousTask();
    this.backgroundLimited = Tracker.get().isBackgroundLimited();
  }

  private startTimer(): void {
    if (this.timerId >= 0) {
      return;
    }
    this.timerId = setInterval(() => {
      this.readSnapshot();
      this.followIfNeeded();
      this.moveEndMarker();
      this.refreshTrack();
    }, 500);
  }

  private stopTimer(): void {
    if (this.timerId >= 0) {
      clearInterval(this.timerId);
      this.timerId = -1;
    }
  }

  private readSnapshot(): void {
    const store = AppStore.get();
    let source: ActiveWorkout | null = store.active;
    if (source === null && Tracker.get().isActive()) {
      source = Tracker.get().snapshot();
    }
    if (source === null) {
      this.snap = new ActiveWorkout();
      return;
    }
    this.snap = cloneActive(source);
  }

  private toast(message: string): void {
    try {
      this.getUIContext().getPromptAction().showToast({ message: message, duration: 2000 });
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  private handleMapReady(bridge: MapBridge): void {
    this.bridge = bridge;
    this.lastDrawMs = 0;
    this.refreshTrack();
    if (this.snap.hasFix) {
      bridge.moveTo(this.snap.lastLat, this.snap.lastLng, 17, false);
      this.lastFollowLat = this.snap.lastLat;
      this.lastFollowLng = this.snap.lastLng;
    } else {
      this.centerOnCurrentFix();
    }
  }

  /** 地图刚创建、Tracker 还没吐点时，主动抓一次当前定位，不把用户留在默认城市。 */
  private centerOnCurrentFix(): void {
    const run = async (): Promise<void> => {
      const fix = await LocationService.get().getFreshFix(15000, 5000);
      if (fix === null || !LocationService.isUsableFix(fix) || this.bridge === null || !this.alive) {
        return;
      }
      this.bridge.moveTo(fix.lat, fix.lng, 17, false);
      this.lastFollowLat = fix.lat;
      this.lastFollowLng = fix.lng;
    };
    run();
  }

  private handleCameraIdle(bbox: number[]): void {
    if (!this.following || !this.snap.hasFix || bbox.length !== 4) {
      return;
    }
    // 自己推镜头也会触发 idle：动画没走完时中心离最新点还远，不能当成用户拖动。
    if (this.bridge !== null && this.bridge.isProgrammaticMoveRecent(1500)) {
      return;
    }
    const centerLat = (bbox[1] + bbox[3]) / 2;
    const centerLng = (bbox[0] + bbox[2]) / 2;
    if (Geo.distance(centerLat, centerLng, this.snap.lastLat, this.snap.lastLng) > 120) {
      this.following = false;
    }
  }

  /** 用户拖动地图：暂停跟随，等他自己点「回到位置」。 */
  private handleUserDrag(): void {
    if (this.following) {
      this.following = false;
    }
  }

  private followIfNeeded(): void {
    if (!this.following || this.bridge === null) {
      return;
    }
    const snap = this.snap;
    if (!snap.hasFix) {
      return;
    }
    let moved = Number.MAX_VALUE;
    if (this.lastFollowLat !== 0 || this.lastFollowLng !== 0) {
      moved = Geo.distance(this.lastFollowLat, this.lastFollowLng, snap.lastLat, snap.lastLng);
      if (moved < 3) {
        return;
      }
    }
    // 小步用 moveCamera 直接跟，动画每一步都要 480 ms，连续重排会让镜头看着"追不上"；
    // 只有一次跳很远（切回前台、丢过定位）才用动画过渡。
    this.bridge.moveTo(snap.lastLat, snap.lastLng, 17, moved > 60);
    this.lastFollowLat = snap.lastLat;
    this.lastFollowLng = snap.lastLng;
  }

  private returnToPosition(): void {
    this.following = true;
    if (!this.snap.hasFix || this.bridge === null) {
      return;
    }
    this.bridge.moveTo(this.snap.lastLat, this.snap.lastLng, 17, true);
    this.lastFollowLat = this.snap.lastLat;
    this.lastFollowLng = this.snap.lastLng;
  }

  /** 终点标记跟随最新定位；轨迹线仍由 refreshTrack 每 3 s 重绘。 */
  private moveEndMarker(): void {
    if (!this.snap.hasFix || this.bridge === null) {
      return;
    }
    this.bridge.moveTrackEnd(this.snap.lastLat, this.snap.lastLng);
  }

  /** 每秒最多刷新一次，直接增量更新折线；不再每 3 s 读一次本地数据库。 */
  private refreshTrack(): void {
    if (this.bridge === null) {
      return;
    }
    const now = Date.now();
    if (now - this.lastDrawMs < 1000) {
      return;
    }
    this.lastDrawMs = now;
    const points = Tracker.get().currentPoints();
    if (points.length === this.lastDrawPointCount) {
      return;
    }
    this.lastDrawPointCount = points.length;
    this.bridge.drawTrack(points, this.sport, true);
    this.drawCandidate();
  }

  /** 候选环由 Tracker 算好放在 AppStore，不在 UI 线程重跑 ClosureDetector。 */
  private drawCandidate(): void {
    if (this.bridge === null) {
      return;
    }
    const preview = AppStore.get().pendingPreview;
    if (preview === null) {
      if (this.lastPreviewKey.length > 0) {
        this.bridge.clearPreview();
        this.lastPreviewKey = '';
      }
      return;
    }
    const firstPolygon = preview.coordinates.length > 0 ? preview.coordinates[0] : null;
    const ring = firstPolygon !== null && firstPolygon.length > 0 ? firstPolygon[0] : null;
    const key = preview.coordinates.length + ':' + (ring === null ? 0 : ring.length);
    if (key === this.lastPreviewKey) {
      return;
    }
    this.lastPreviewKey = key;
    this.bridge.drawPreview(preview, this.sport, false);
  }

  private statusText(): string {
    return Copy.statusLine(this.sport, this.snap.signalWeak, this.snap.canClose,
      this.snap.closeButSmall, this.snap.needCloserM, this.snap.autoPaused);
  }

  private paceText(): string {
    if (this.sport === Sport.Ride) {
      return Format.speedFrom(this.snap.distanceM, this.snap.movingDurationS);
    }
    return Format.paceFrom(this.snap.distanceM, this.snap.movingDurationS);
  }

  private async togglePause(): Promise<void> {
    try {
      if (this.snap.status === 'paused') {
        await Tracker.get().resume();
      } else {
        await Tracker.get().pause(false);
      }
      this.readSnapshot();
    } catch (error) {
      Logger.warn(TAG, 'pause / resume failed');
      this.toast('操作没有完成，请再试一次');
    }
  }

  private confirmEnd(): void {
    AlertDialog.show({
      title: '结束这次运动',
      message: Copy.endConfirm(this.snap.canClose, this.sport),
      primaryButton: {
        value: '继续运动',
        action: () => {
        }
      },
      secondaryButton: {
        value: '确认结束',
        fontColor: ThemeService.tokens().layer(this.sport),
        action: () => {
          this.finishWorkout();
        }
      }
    });
  }

  private async finishWorkout(): Promise<void> {
    this.stopTimer();
    try {
      const localId = await Tracker.get().finish();
      if (localId.length === 0) {
        this.toast('没有正在记录的运动');
        this.startTimer();
        return;
      }
      const params = new NavParams();
      params.sessionId = localId;
      params.sport = this.sport;
      params.sportProvided = true;
      Nav.pushWithParams(Nav.SETTLEMENT, params);
    } catch (error) {
      Logger.error(TAG, 'finish failed');
      this.toast('结束没有完成，请再试一次');
      this.startTimer();
    }
  }

  @Builder
  topBar() {
    Stack({ alignContent: Alignment.Center }) {
      Row() {
        Row({ space: 4 }) {
          AppIcon({ name: 'back', iconSize: 20, color: ThemeService.tokens().text })
          AppText({ text: '收起', role: 'bodySmall', color: ThemeService.tokens().text })
        }
        .height(Metric.TOUCH_MIN)
        .padding({ left: Space.S, right: Space.S })
        .accessibilityText('收起到地图')
        .onClick(() => {
          Nav.pop();
        })
        Blank()
        Text(this.snap.signalWeak ? '信号弱' : Copy.signalGood())
          .fontSize(FontSize.CAPTION)
          .fontColor(this.snap.signalWeak ? ThemeService.tokens().accent : ThemeService.tokens().textSecondary)
      }
      .width('100%')
      .height(Metric.TOUCH_MIN)
      .padding({ left: Space.S, right: Space.L })
      .alignItems(VerticalAlign.Center)

      Text(Format.sportName(this.sport))
        .fontSize(FontSize.BODY)
        .fontWeight(FontWeight.Medium)
        .fontColor(ThemeService.tokens().text)
    }
    .width('100%')
    .height(48)
    .backgroundColor(ThemeService.tokens().canvas)
  }

  private closePercent(): number {
    const threshold = sportConfig(this.sport).closeThresholdM;
    if (this.snap.canClose || this.snap.closeButSmall) {
      return 100;
    }
    if (this.snap.needCloserM <= 0 || threshold <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(100, (1 - this.snap.needCloserM / threshold) * 100));
  }

  private closeGapLabel(): string {
    if (this.snap.pointCount === 0) {
      return '准备';
    }
    if (this.snap.canClose) {
      return '可收口';
    }
    if (this.snap.closeButSmall) {
      return '圈还小';
    }
    if (this.snap.needCloserM <= 0) {
      // 还没有可收口的更早轨迹点（路还没走够一圈），没有“还差多少米”可讲。
      // 之前这里会显示「0 m」，看起来像已经贴上了。
      return '—';
    }
    return Math.ceil(this.snap.needCloserM) + ' m';
  }

  private compassText(): string {
    const text = this.statusText();
    if (text.length > 0) {
      return text;
    }
    return this.snap.pointCount === 0 ? '开始移动后显示收口' : '继续沿路走';
  }

  private closeColor(): string {
    if (this.snap.closeButSmall) {
      return ThemeService.tokens().accent;
    }
    if (this.snap.canClose) {
      return ThemeService.tokens().layer(this.sport);
    }
    return ThemeService.tokens().textSecondary;
  }

  @Builder
  closureCompass() {
    Row({ space: Space.M }) {
      Stack({ alignContent: Alignment.Center }) {
        Progress({ value: this.closePercent(), total: 100, type: ProgressType.Ring })
          .width(52)
          .height(52)
          .color(this.closeColor())
          .backgroundColor(ThemeService.tokens().line)
          .style({ strokeWidth: 5 })
        Text(this.closeGapLabel())
          .fontSize(FontSize.MICRO)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.closeColor())
          .textAlign(TextAlign.Center)
          .width(42)
          .maxLines(2)
      }
      .width(52)
      .height(52)

      Column({ space: 2 }) {
        Text(this.compassText())
          .fontSize(FontSize.CAPTION)
          .fontColor(this.snap.signalWeak ? ThemeService.tokens().accent : ThemeService.tokens().text)
          .width('100%')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text('收口罗盘')
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .height(56)
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  infoPanel() {
    Column({ space: Space.XS }) {
      this.closureCompass()
      Row() {
        AppText({ text: Format.clock(this.snap.durationS), role: 'display', color: ThemeService.tokens().text,
          tabular: true, textAlignValue: TextAlign.Center, textWidth: '100%' })
      }
      .width('100%')
      .constraintSize({ minHeight: 72 })
      .padding({ top: 4, bottom: 4 })
      Row() {
        Row() {
          AppText({ text: Format.distance(this.snap.distanceM), role: 'body', color: ThemeService.tokens().text,
            textAlignValue: TextAlign.Center, textWidth: '100%' })
        }
        .layoutWeight(1)
        .width(0)

        Row() {
          AppText({ text: this.paceText(), role: 'body', color: ThemeService.tokens().text,
            textAlignValue: TextAlign.Center, textWidth: '100%' })
        }
        .layoutWeight(1)
        .width(0)
      }
      .width('100%')
      .constraintSize({ minHeight: 38 })
      if (this.snap.previewAreaM2 > 0) {
        Row() {
          AppText({ text: '预计圈住 ' + Format.area(this.snap.previewAreaM2), role: 'bodySmall',
            color: ThemeService.tokens().textSecondary, textAlignValue: TextAlign.Center, textWidth: '100%' })
        }
        .width('100%')
        .constraintSize({ minHeight: 30 })
      }
      Blank()
      Row({ space: Space.M }) {
        Column() {
          PrimaryButton({
            label: this.snap.status === 'paused' ? '继续' : '暂停',
            outlined: true,
            onTap: () => {
              this.togglePause();
            }
          })
        }
        .layoutWeight(1)

        Column() {
          PrimaryButton({
            label: '结束',
            fillColor: ThemeService.tokens().layer(this.sport),
            textColor: ThemeService.tokens().onLayer(this.sport),
            onTap: () => {
              this.confirmEnd();
            }
          })
        }
        .layoutWeight(1)
      }
      .width('100%')
      .margin({ top: Space.XS })
    }
    .width('100%')
    .constraintSize({ minHeight: Metric.INFO_PANEL_HEIGHT })
    .padding({ left: Space.L, right: Space.L, top: Space.M, bottom: Space.M })
    .backgroundColor(ThemeService.tokens().canvas)
    .borderRadius({ topLeft: Metric.SHEET_RADIUS, topRight: Metric.SHEET_RADIUS })
  }

  build() {
    NavDestination() {
      Column() {
        this.topBar()
        if (this.offline) {
          Row() {
            Text(Copy.offlineRunBanner())
              .fontSize(FontSize.CAPTION)
              .fontColor(ThemeService.tokens().textSecondary)
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
          }
          .width('100%')
          .padding({ left: Space.L, right: Space.L, top: Space.S, bottom: Space.S })
          .backgroundColor(ThemeService.tokens().surfaceSunken)
          .accessibilityText(Copy.offlineRunBanner())
        }
        if (this.backgroundLimited) {
          Row({ space: Space.S }) {
            Text(Copy.backgroundLimitedBanner())
              .fontSize(FontSize.CAPTION)
              .fontColor(ThemeService.tokens().danger)
              .layoutWeight(1)
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            Text(Copy.backgroundLimitedAction())
              .fontSize(FontSize.CAPTION)
              .fontWeight(FontWeight.Medium)
              .fontColor(ThemeService.tokens().danger)
              .padding({ left: Space.S, right: Space.S, top: 4, bottom: 4 })
              .onClick(() => {
                this.retryBackgroundTask();
              })
          }
          .width('100%')
          .padding({ left: Space.L, right: Space.L, top: Space.S, bottom: Space.S })
          .backgroundColor(ThemeService.tokens().surfaceSunken)
          .accessibilityText(Copy.backgroundLimitedBanner())
        }
        Stack({ alignContent: Alignment.BottomEnd }) {
          MapCanvas({
            initialLat: this.mapLat,
            initialLng: this.mapLng,
            initialZoom: 17,
            myLocationEnabled: false,
            onReady: (bridge: MapBridge) => {
              this.handleMapReady(bridge);
            },
            onCameraIdle: (bbox: number[], zoom: number) => {
              this.handleCameraIdle(bbox);
            },
            onTerritoryClick: (id: string) => {
            },
            onUserDrag: () => {
              this.handleUserDrag();
            }
          })
          if (!this.following) {
            Row() {
              Text('回到位置')
                .fontSize(FontSize.CAPTION)
                .fontColor(ThemeService.tokens().text)
            }
            .height(Metric.TOUCH_MIN)
            .padding({ left: Space.M, right: Space.M })
            .borderRadius(20)
            .borderWidth(1)
            .borderColor(ThemeService.tokens().line)
            .backgroundColor(ThemeService.tokens().canvas)
            .margin({ right: Space.M, bottom: Space.M })
            .accessibilityText('回到位置')
            .onClick(() => {
              this.returnToPosition();
            })
          }
        }
        .width('100%')
        .layoutWeight(1)
        this.infoPanel()
      }
      .width('100%')
      .height('100%')
      .backgroundColor(ThemeService.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
