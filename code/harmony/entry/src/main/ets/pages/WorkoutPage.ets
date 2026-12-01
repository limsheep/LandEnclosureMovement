import { AppConfig } from '../services/Config';
import { ActiveWorkout, AppStore } from '../services/AppStore';
import { LocalDb } from '../services/LocalDb';
import { SessionCodec } from '../services/LocalSession';
import { Nav, NavParams } from '../services/Nav';
import { Tracker } from '../services/Tracker';
import { ClosureDetector } from '../common/Closure';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { Geo } from '../common/Geo';
import { Palette, Metrics as Metric, Space } from '../common/Theme';
import { Geometry, Sport, TrackPoint } from '../common/Types';
import { Events, EventBus } from '../utils/EventBus';
import { Logger } from '../utils/Logger';
import { MapBridge, MapCanvas } from '../components/MapCanvas';
import { PrimaryButton } from '../components/PrimaryButton';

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

  private sport: Sport = Sport.Run;
  private mapLat: number = AppConfig.DEFAULT_LAT;
  private mapLng: number = AppConfig.DEFAULT_LNG;
  private bridge: MapBridge | null = null;
  private timerId: number = -1;
  private alive: boolean = true;
  private lastDrawMs: number = 0;
  private lastDrawPointCount: number = -1;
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
    this.readSnapshot();
    EventBus.on(Events.WORKOUT, this.onWorkoutChanged);
    this.startTimer();
  }

  aboutToDisappear(): void {
    this.alive = false;
    this.stopTimer();
    EventBus.off(Events.WORKOUT, this.onWorkoutChanged);
    this.bridge = null;
  }

  private onWorkoutChanged = (payload: string): void => {
    this.readSnapshot();
  };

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
    }
  }

  private handleCameraIdle(bbox: number[]): void {
    if (!this.following || !this.snap.hasFix || bbox.length !== 4) {
      return;
    }
    const centerLat = (bbox[1] + bbox[3]) / 2;
    const centerLng = (bbox[0] + bbox[2]) / 2;
    if (Geo.distance(centerLat, centerLng, this.snap.lastLat, this.snap.lastLng) > 60) {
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
    if (this.lastFollowLat !== 0 || this.lastFollowLng !== 0) {
      if (Geo.distance(this.lastFollowLat, this.lastFollowLng, snap.lastLat, snap.lastLng) < 3) {
        return;
      }
    }
    this.bridge.moveTo(snap.lastLat, snap.lastLng, 17, true);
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

  /** 每 3 秒最多重绘一次轨迹；候选环用低透明度实心 + 描边（MapPolygon 不支持虚线）。 */
  private async refreshTrack(): Promise<void> {
    const active = AppStore.get().active;
    if (active === null || this.bridge === null) {
      return;
    }
    const now = Date.now();
    if (now - this.lastDrawMs < 3000) {
      return;
    }
    this.lastDrawMs = now;
    let json = '';
    try {
      const session = await LocalDb.get().getSession(active.sessionId);
      if (session === null) {
        return;
      }
      json = session.pointsJson;
    } catch (error) {
      Logger.warn(TAG, 'read local session failed');
      return;
    }
    if (!this.alive || this.bridge === null) {
      return;
    }
    const points = SessionCodec.decodePoints(json);
    if (points.length === this.lastDrawPointCount) {
      return;
    }
    this.lastDrawPointCount = points.length;
    this.bridge.drawTrack(points, this.sport);
    this.drawCandidate(points);
  }

  private drawCandidate(points: TrackPoint[]): void {
    if (this.bridge === null) {
      return;
    }
    if (points.length < 4) {
      this.bridge.clearPreview();
      return;
    }
    // ClosureDetector 假设 seq 与数组下标一致，恢复/续跑的点列先重排。
    const copy: TrackPoint[] = [];
    for (let i = 0; i < points.length; i++) {
      const point = new TrackPoint();
      point.seq = i;
      point.lat = points[i].lat;
      point.lng = points[i].lng;
      point.altitude = points[i].altitude;
      point.accuracy = points[i].accuracy;
      point.speed = points[i].speed;
      point.ts = points[i].ts;
      point.segment = points[i].segment;
      copy.push(point);
    }
    const detector = new ClosureDetector(this.sport);
    detector.load(copy);
    const hint = detector.evaluate();
    if (hint.candidate === null || hint.candidate.areaM2 <= 0 || hint.candidate.ring.length < 3) {
      this.bridge.clearPreview();
      return;
    }
    const simplified = Geo.simplifyRing(hint.candidate.ring, 3, 200);
    if (simplified.length < 3) {
      this.bridge.clearPreview();
      return;
    }
    const geometry = new Geometry();
    geometry.type = 'MultiPolygon';
    geometry.coordinates = [[simplified]];
    this.bridge.drawPreview(geometry, this.sport, false);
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
        fontColor: Palette.layer(this.sport),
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
        Text('‹ 收起到地图')
          .fontSize(13)
          .fontColor($r('app.color.ink'))
          .height(Metric.TOUCH_MIN)
          .padding({ left: Space.S, right: Space.S })
          .accessibilityText('收起到地图')
          .onClick(() => {
            Nav.pop();
          })
        Blank()
        Text(this.snap.signalWeak ? '信号弱' : Copy.signalGood())
          .fontSize(13)
          .fontColor(this.snap.signalWeak ? Palette.PENDING : $r('app.color.ink_secondary'))
      }
      .width('100%')
      .height(Metric.TOUCH_MIN)
      .padding({ left: Space.S, right: Space.L })
      .alignItems(VerticalAlign.Center)

      Text(Format.sportName(this.sport))
        .fontSize(16)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.ink'))
    }
    .width('100%')
    .height(48)
    .backgroundColor($r('app.color.paper'))
  }

  @Builder
  infoPanel() {
    Column({ space: Space.XS }) {
      if (this.statusText().length > 0) {
        Text(this.statusText())
          .fontSize(13)
          .fontColor(this.snap.signalWeak ? $r('app.color.pending') : $r('app.color.ink'))
          .width('100%')
          .height(22)
          .textAlign(TextAlign.Center)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      Text(Format.clock(this.snap.durationS))
        .fontSize(32)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
        .width('100%')
        .height(36)
        .textAlign(TextAlign.Center)
      Row() {
        Text(Format.distance(this.snap.distanceM))
          .fontSize(16)
          .fontColor($r('app.color.ink'))
          .layoutWeight(1)
          .textAlign(TextAlign.Center)
        Text(this.paceText())
          .fontSize(16)
          .fontColor($r('app.color.ink'))
          .layoutWeight(1)
          .textAlign(TextAlign.Center)
      }
      .width('100%')
      .height(24)
      if (this.snap.previewAreaM2 > 0) {
        Text('预计圈住 ' + Format.area(this.snap.previewAreaM2))
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))
          .width('100%')
          .height(20)
          .textAlign(TextAlign.Center)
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
            fillColor: Palette.layer(this.sport),
            textColor: Palette.onLayer(this.sport),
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
    .backgroundColor($r('app.color.paper'))
    .borderRadius({ topLeft: Metric.SHEET_RADIUS, topRight: Metric.SHEET_RADIUS })
  }

  build() {
    NavDestination() {
      Column() {
        this.topBar()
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
            }
          })
          if (!this.following) {
            Row() {
              Text('回到位置')
                .fontSize(13)
                .fontColor($r('app.color.ink'))
            }
            .height(Metric.TOUCH_MIN)
            .padding({ left: Space.M, right: Space.M })
            .borderRadius(20)
            .borderWidth(1)
            .borderColor($r('app.color.line'))
            .backgroundColor($r('app.color.paper'))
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
      .backgroundColor($r('app.color.paper'))
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
  }
}
