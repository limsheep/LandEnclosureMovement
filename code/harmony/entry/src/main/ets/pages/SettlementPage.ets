import { AppConfig } from '../services/Config';
import { AppStore } from '../services/AppStore';
import { LocalDb } from '../services/LocalDb';
import { LocalSession, SessionCodec } from '../services/LocalSession';
import { Nav } from '../services/Nav';
import { SettlementService } from '../services/SettlementService';
import { ClosureDetector } from '../common/Closure';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { Geo } from '../common/Geo';
import { FontSize, Metrics as Metric, Palette, Space, ThemeTokens } from '../common/Theme';
import { Geometry, Sport, TerritoryResult, TrackPoint } from '../common/Types';
import { Events, EventBus } from '../utils/EventBus';
import { Logger } from '../utils/Logger';
import { MapBridge, MapCanvas } from '../components/MapCanvas';
import { PrimaryButton } from '../components/PrimaryButton';
import { DrawCheck } from '../components/DrawCheck';
import { RollingNumber } from '../components/RollingNumber';
import { AppText } from '../components/AppText';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'SettlementPage';

/**
 * 结算页（全屏 NavDestination）。参数 Nav.params.sessionId 是本机记录 id。
 * 状态：确认中 / 已发放 / 未发放 / 等待同步。
 */
@Component
export struct SettlementPage {
  /** 仅视觉夹具使用：跳过本地记录加载，渲染一次已落印的样例。 */
  @Prop preview: boolean = false;
  @State loaded: boolean = false;
  @State missing: boolean = false;
  @State sport: Sport = Sport.Run;
  @State result: TerritoryResult = TerritoryResult.Pending;
  @State pendingSync: boolean = true;
  @State netGainM2: number = 0;
  @State gainedFromOthersM2: number = 0;
  @State grantedAreaM2: number = 0;
  @State layerTotalM2: number = 0;
  @State slow: boolean = false;
  @State retrying: boolean = false;
  @State sealScale: number = 0.7;
  @State sealOpacity: number = 0;
  @State showSeal: boolean = false;
  @State showSkip: boolean = false;
  @State displayNetGain: number = 0;
  /** 落印面板：影响领地数 / 赛季分 / 名次，按 0→1→2 分段浮现。 */
  @State affectedTerritoryCount: number = 0;
  @State seasonPoints: number = 0;
  @State seasonRank: number = 0;
  @State stampStage: number = 0;
  /** 落印视觉三段：纸色蒙版（轨迹淡出）、渗墨、印章边缘收紧。 */
  @State stampWash: number = 0;
  @State inkScale: number = 0;
  @State inkOpacity: number = 0;
  @State ringProgress: number = 0;
  @State particleProgress: number = 0;
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;

  private localId: string = '';
  private trackPoints: TrackPoint[] = [];
  private grantGeometry: Geometry | null = null;
  private bridge: MapBridge | null = null;
  private slowTimer: number = -1;
  private seenFinal: boolean = false;
  private sealAnimated: boolean = false;
  private sealShowTimer: number = -1;
  private sealCountTimer: number = -1;
  private sealDoneTimer: number = -1;

  aboutToAppear(): void {
    if (this.preview) {
      this.applyPreview();
      return;
    }
    this.localId = Nav.params.sessionId;
    this.loadSession();
    EventBus.on(Events.SESSIONS, this.onSessionsChanged);
    this.slowTimer = setTimeout(() => {
      this.slowTimer = -1;
      this.slow = true;
    }, 10000);
  }

  private applyPreview(): void {
    this.localId = 'preview';
    this.loaded = true;
    this.missing = false;
    this.slow = false;
    this.sport = Sport.Run;
    this.result = TerritoryResult.Granted;
    this.pendingSync = false;
    this.netGainM2 = 18400;
    this.gainedFromOthersM2 = 6200;
    this.grantedAreaM2 = 24600;
    this.layerTotalM2 = 126000;
    this.affectedTerritoryCount = 3;
    this.seasonPoints = 209;
    this.seasonRank = 12;
    this.trackPoints = [];
    this.grantGeometry = null;
    this.finishSeal(this.netGainM2);
  }

  aboutToDisappear(): void {
    this.clearSealTimers();
    if (this.slowTimer >= 0) {
      clearTimeout(this.slowTimer);
      this.slowTimer = -1;
    }
    EventBus.off(Events.SESSIONS, this.onSessionsChanged);
    this.bridge = null;
  }

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private onSessionsChanged = (payload: string): void => {
    if (payload.length > 0 && payload !== this.localId) {
      return;
    }
    this.loadSession();
  };

  private async loadSession(): Promise<void> {
    if (this.localId.length === 0) {
      this.missing = true;
      this.loaded = true;
      return;
    }
    let session: LocalSession | null = null;
    try {
      session = await LocalDb.get().getSession(this.localId);
    } catch (error) {
      Logger.error(TAG, 'load local session failed');
      this.missing = true;
      this.loaded = true;
      return;
    }
    if (session === null) {
      this.missing = true;
      this.loaded = true;
      return;
    }
    this.applySession(session);
    this.loaded = true;
  }

  private applySession(session: LocalSession): void {
    this.sport = session.sport;
    // 服务端结果一旦到达，就不再被旧的 pending 快照覆盖（避免闪回“确认中”）。
    if (this.seenFinal &&
      (session.result === TerritoryResult.Pending || session.result === TerritoryResult.Offline)) {
      return;
    }
    if (session.result !== TerritoryResult.Pending && session.result !== TerritoryResult.Offline) {
      this.seenFinal = true;
    }
    const becameGranted = session.result === TerritoryResult.Granted &&
      this.result !== TerritoryResult.Granted;
    this.result = session.result;
    if (becameGranted && !this.sealAnimated) {
      this.sealAnimated = true;
      this.startSeal(session.netGainM2);
    }
    this.pendingSync = session.pendingSync;
    this.netGainM2 = session.netGainM2;
    this.gainedFromOthersM2 = session.gainedFromOthersM2;
    this.grantedAreaM2 = session.grantedAreaM2;
    this.layerTotalM2 = session.layerTotalM2;
    this.affectedTerritoryCount = session.affectedTerritoryCount;
    this.seasonPoints = session.seasonPoints;
    this.seasonRank = session.seasonRank;
    this.trackPoints = SessionCodec.decodePoints(session.pointsJson);
    this.grantGeometry = this.parseGeometry(session.geometryJson);
    if (this.grantGeometry === null && this.result === TerritoryResult.Pending) {
      // Tracker.finish 会清掉 pendingPreview，这里用本机点列重算一次待确认区域。
      this.grantGeometry = this.buildPreviewGeometry(this.trackPoints);
    }
    if (this.grantGeometry === null && this.result === TerritoryResult.Pending) {
      this.grantGeometry = AppStore.get().pendingPreview;
    }
    this.paintMap();
  }

  /** 由本机点列重算候选闭合环，作为待确认纹理。 */
  private buildPreviewGeometry(points: TrackPoint[]): Geometry | null {
    if (points.length < 4) {
      return null;
    }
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
      return null;
    }
    const simplified = Geo.simplifyRing(hint.candidate.ring, 3, 200);
    if (simplified.length < 3) {
      return null;
    }
    const geometry = new Geometry();
    geometry.type = 'MultiPolygon';
    geometry.coordinates = [[simplified]];
    return geometry;
  }

  private clearSealTimers(): void {
    if (this.sealShowTimer >= 0) {
      clearTimeout(this.sealShowTimer);
      this.sealShowTimer = -1;
    }
    if (this.sealCountTimer >= 0) {
      clearInterval(this.sealCountTimer);
      this.sealCountTimer = -1;
    }
    if (this.sealDoneTimer >= 0) {
      clearTimeout(this.sealDoneTimer);
      this.sealDoneTimer = -1;
    }
  }

  private finishSeal(target: number): void {
    this.clearSealTimers();
    this.displayNetGain = target;
    this.showSeal = true;
    this.showSkip = false;
    this.sealScale = 1;
    this.sealOpacity = 1;
    this.stampStage = 2;
    this.stampWash = 1;
    this.inkScale = 1;
    this.inkOpacity = 0.18;
    this.ringProgress = 1;
  }

  private startSeal(target: number): void {
    this.clearSealTimers();
    this.displayNetGain = 0;
    this.showSeal = false;
    this.showSkip = true;
    this.stampStage = 0;
    this.stampWash = 0;
    this.inkScale = 0.2;
    this.inkOpacity = 0;
    this.ringProgress = 0;
    if (AppStorage.get<boolean>('settings.reduceMotion') === true) {
      this.finishSeal(target);
      return;
    }
    this.sealScale = 0.7;
    this.sealOpacity = 0;
    // 第一段：纸色蒙版盖上，轨迹淡出
    setTimeout(() => {
      animateTo({ duration: 420, curve: Curve.EaseOut }, () => {
        this.stampWash = 1;
      });
    }, 0);
    // 第二段：渗墨
    setTimeout(() => {
      animateTo({ duration: 460, curve: Curve.Friction }, () => {
        this.inkScale = 1;
        this.inkOpacity = 0.18;
      });
    }, 220);
    // 第三段：印章边缘收紧（边界绘制感）
    setTimeout(() => {
      animateTo({ duration: 420, curve: Curve.EaseInOut }, () => {
        this.ringProgress = 1;
      });
    }, 420);
    this.sealShowTimer = setTimeout(() => {
      this.showSeal = true;
      this.displayNetGain = target;
      this.particleProgress = 0;
      animateTo({ duration: 360, curve: Curve.Friction }, () => {
        this.sealScale = 1;
        this.sealOpacity = 1;
      });
      animateTo({ duration: 420, curve: Curve.EaseOut }, () => {
        this.particleProgress = 1;
      });
    }, 160);
    // 落印分三步浮现：面积数字 → 影响领地数 → 赛季分/名次。
    setTimeout(() => {
      this.stampStage = 1;
    }, 640);
    setTimeout(() => {
      this.stampStage = 2;
    }, 1000);
    this.sealDoneTimer = setTimeout(() => {
      this.finishSeal(target);
    }, 1200);
  }

  private skipSeal(): void {
    this.finishSeal(this.netGainM2);
  }

  private parseGeometry(json: string): Geometry | null {
    if (json.length === 0) {
      return null;
    }
    try {
      const geometry = JSON.parse(json) as Geometry;
      if (geometry === null || geometry.coordinates.length === 0) {
        return null;
      }
      return geometry;
    } catch (error) {
      return null;
    }
  }

  private handleMapReady(bridge: MapBridge): void {
    this.bridge = bridge;
    this.paintMap();
  }

  private paintMap(): void {
    if (this.bridge === null) {
      return;
    }
    if (this.trackPoints.length > 1) {
      this.bridge.drawTrack(this.trackPoints, this.sport);
    } else {
      this.bridge.clearTrack();
    }
    if (this.grantGeometry !== null) {
      this.bridge.drawPreview(this.grantGeometry, this.sport, this.result !== TerritoryResult.Granted);
    } else {
      this.bridge.clearPreview();
    }
    this.fitCamera();
  }

  private fitCamera(): void {
    if (this.bridge === null) {
      return;
    }
    if (this.result === TerritoryResult.Granted && this.grantGeometry !== null) {
      this.bridge.fitGeometry(this.grantGeometry, 40);
      return;
    }
    if (this.trackPoints.length > 1) {
      this.bridge.fitPoints(this.trackPoints, 40);
    }
  }

  /** 离线 / 待确认时的手动重试；结果通过 Events.SESSIONS 回来后再刷新。 */
  private async retrySettle(): Promise<void> {
    if (this.retrying) {
      return;
    }
    this.retrying = true;
    try {
      await SettlementService.get().submit(this.localId);
    } finally {
      this.retrying = false;
    }
  }

  private complete(): void {
    if (this.result === TerritoryResult.Granted && this.grantGeometry !== null) {
      // 清掉通知页可能留下的落点运动层，避免把结算后的地图框到别的层。
      AppStorage.setOrCreate<string>('focusSport', '');
      AppStorage.delete('focusBbox');
      AppStore.get().focusGeometry = this.grantGeometry;
      EventBus.emit(Events.TERRITORIES, 'focus');
    }
    Nav.clearToRoot();
  }

  private openRecords(): void {
    // 记录页是主框架的 Tab 内容，不压栈：清回根页并请求切到「记录」。
    AppStorage.setOrCreate<number>('homeTabIndex', 1);
    Nav.clearToRoot();
  }

  /** 位置点凑不到两个：服务端只能拒收，跟「轨迹不合规」是两回事。 */
  private noFix(): boolean {
    return this.result === TerritoryResult.Rejected && this.trackPoints.length < 2;
  }

  private titleText(): string {
    return this.noFix() ? Copy.noFixTitle() : Copy.resultTitle(this.result, this.sport);
  }

  private auxText(): string {
    return this.noFix() ? Copy.noFixAux() : Copy.resultAux(this.result, this.sport);
  }

  private showMergedLine(): boolean {
    return this.grantedAreaM2 > 0 && this.netGainM2 < this.grantedAreaM2 * 0.5;
  }

  @Builder
  seal() {
    Column({ space: 4 }) {
      Stack({ alignContent: Alignment.Center }) {
        // 渗墨：印章落下前先洇开一圈
        Circle()
          .width(132)
          .height(132)
          .fill(this.tokens().layer(this.sport))
          .opacity(this.inkOpacity)
          .scale({ x: this.inkScale, y: this.inkScale })
          .blur(10)
        ForEach([0, 1, 2, 3, 4, 5], (i: number) => {
          Circle()
            .width(4)
            .height(4)
            .fill(this.tokens().accent)
            .translate({
              x: Math.cos(i * Math.PI / 3) * 34 * this.particleProgress,
              y: Math.sin(i * Math.PI / 3) * 34 * this.particleProgress
            })
            .opacity(0.7 * (1 - this.particleProgress))
        }, (i: number) => i.toString())
        Circle()
          .width(88)
          .height(88)
          .fill(this.tokens().layer(this.sport))
          .opacity(0.12)
        Circle()
          .width(76)
          .height(76)
          .fill(Color.Transparent)
          .stroke(this.tokens().layer(this.sport))
          .strokeWidth(2 + (1 - this.ringProgress) * 8)
        Text('印')
          .fontSize(FontSize.HERO)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.tokens().layer(this.sport))
      }
      .width(88)
      .height(88)
      .scale({ x: this.sealScale, y: this.sealScale })
      .opacity(this.sealOpacity)
      Text('已落印')
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().layer(this.sport))
        .opacity(this.sealOpacity)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Center)
    .margin({ top: Space.S, bottom: Space.XS })
  }

  @Builder
  resultBody() {
    Column({ space: Space.S }) {
      if (!this.loaded) {
        LoadingProgress()
          .width(32)
          .height(32)
          .color(this.tokens().layer(this.sport))
          .margin({ top: Space.L, bottom: Space.L })
      } else if (this.missing) {
        Text('没有找到这条记录')
          .fontSize(FontSize.TITLE)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.tokens().text)
          .width('100%')
        Text('它可能已经被删除。')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
        Column() {
          PrimaryButton({
            label: '完成',
            fillColor: ThemeService.tokens().text,
            textColor: ThemeService.tokens().canvas,
            onTap: () => {
              this.complete();
            }
          })
        }
        .width('100%')
        .margin({ top: Space.L })
      } else {
        if (this.result === TerritoryResult.Granted) {
          if (this.showSkip) {
            Row() {
              Blank()
              Text('跳过')
                .fontSize(FontSize.CAPTION)
                .fontColor(this.tokens().textSecondary)
                .constraintSize({ minHeight: 28 })
                .padding({ left: 10, right: 10, top: 4, bottom: 4 })
                .onClick(() => {
                  this.skipSeal();
                })
            }
            .width('100%')
          }
          if (this.showSeal) {
            this.seal()
          }
        }
        Row({ space: 8 }) {
          if (this.result === TerritoryResult.Granted) {
            DrawCheck({ checked: true, boxSize: 22, color: this.tokens().layer(this.sport) })
          }
          AppText({ text: this.titleText(), role: 'h2', color: this.tokens().text })
            .layoutWeight(1)
        }
        .width('100%')
        .alignItems(VerticalAlign.Center)
        if (this.auxText().length > 0) {
          AppText({ text: this.auxText(), role: 'bodySmall', color: this.tokens().textSecondary })
            .width('100%')
        }
        if (this.result === TerritoryResult.Granted) {
          RollingNumber({
            value: this.displayNetGain,
            fontSize: 40,
            signed: true,
            color: this.tokens().layer(this.sport)
          })
            .width('100%')
            .margin({ top: Space.S })
          if (this.gainedFromOthersM2 > 0) {
            Text(Copy.gainedFromOthers(this.gainedFromOthersM2, this.sport))
              .fontSize(FontSize.CAPTION)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
          }
          if (this.showMergedLine()) {
            Text(Copy.mergedGain(this.netGainM2))
              .fontSize(FontSize.CAPTION)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
          }
          if (this.layerTotalM2 > 0) {
            Text(Copy.layerTotal(this.layerTotalM2, this.sport))
              .fontSize(FontSize.CAPTION)
              .fontColor(this.tokens().text)
              .width('100%')
              .margin({ top: Space.XS })
          }
          if (this.affectedTerritoryCount > 0) {
            Text('本次影响 ' + this.affectedTerritoryCount.toString() + ' 块领地')
              .fontSize(FontSize.CAPTION)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
              .opacity(this.stampStage >= 1 ? 1 : 0)
              .animation({ duration: 240, curve: Curve.EaseOut })
          }
          if (this.seasonPoints > 0) {
            Row({ space: 8 }) {
              Text('赛季 +' + this.seasonPoints.toString() + ' 分')
                .fontSize(FontSize.CAPTION)
                .fontColor(this.tokens().text)
              if (this.seasonRank > 0) {
                Text('本周第 ' + this.seasonRank.toString() + ' 名')
                  .fontSize(FontSize.CAPTION)
                  .fontColor(this.tokens().layer(this.sport))
              }
            }
            .width('100%')
            .opacity(this.stampStage >= 2 ? 1 : 0)
            .animation({ duration: 240, curve: Curve.EaseOut })
          }
        }
        if (this.result === TerritoryResult.Granted) {
          Column() {
            PrimaryButton({
              label: '完成',
              fillColor: this.tokens().layer(this.sport),
              textColor: this.tokens().onLayer(this.sport),
              onTap: () => {
                this.complete();
              }
            })
          }
          .width('100%')
          .margin({ top: Space.L })
          Text('查看记录')
            .fontSize(FontSize.SMALL)
            .fontColor(this.tokens().textSecondary)
            .width('100%')
            .constraintSize({ minHeight: Metric.TOUCH_MIN })
            .padding({ top: 6, bottom: 6 })
            .textAlign(TextAlign.Center)
            .margin({ top: Space.XS })
            .onClick(() => {
              this.openRecords();
            })
        } else if (this.result === TerritoryResult.Pending ||
          this.result === TerritoryResult.Offline) {
          if (this.pendingSync) {
            Column() {
              PrimaryButton({
                label: this.retrying ? '正在确认…' : '重新尝试',
                isEnabled: !this.retrying,
                fillColor: this.tokens().layer(this.sport),
                textColor: this.tokens().onLayer(this.sport),
                onTap: () => {
                  this.retrySettle();
                }
              })
            }
            .width('100%')
            .margin({ top: Space.L })

            if (this.slow) {
              Text('先去看记录')
                .fontSize(FontSize.SMALL)
                .fontColor(this.tokens().text)
                .fontWeight(FontWeight.Medium)
                .width('100%')
                .constraintSize({ minHeight: 48 })
                .padding({ top: 6, bottom: 6 })
                .textAlign(TextAlign.Center)
                .margin({ top: Space.XS })
                .onClick(() => {
                  this.openRecords();
                })
            }
          } else {
            Column() {
              PrimaryButton({
                label: '完成',
                fillColor: ThemeService.tokens().text,
                textColor: ThemeService.tokens().canvas,
                onTap: () => {
                  this.complete();
                }
              })
            }
            .width('100%')
            .margin({ top: Space.L })
          }
        } else {
          Column() {
            PrimaryButton({
              label: '完成',
              fillColor: ThemeService.tokens().text,
              textColor: ThemeService.tokens().canvas,
              onTap: () => {
                this.complete();
              }
            })
          }
          .width('100%')
          .margin({ top: Space.L })
          Text(Copy.openRules() + '，看看这次是哪一条没过')
            .fontSize(FontSize.CAPTION)
            .fontColor(this.tokens().textSecondary)
            .width('100%')
            .textAlign(TextAlign.Center)
            .constraintSize({ minHeight: Metric.TOUCH_MIN })
            .padding({ top: 6, bottom: 6 })
            .margin({ top: Space.XS })
            .onClick(() => {
              Nav.push(Nav.RULES);
            })
        }
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding({ left: Space.PAGE, right: Space.PAGE, top: Space.XL, bottom: Space.XL })
  }

  build() {
    NavDestination() {
      Column() {
        Stack({ alignContent: Alignment.Center }) {
          MapCanvas({
            initialLat: AppConfig.DEFAULT_LAT,
            initialLng: AppConfig.DEFAULT_LNG,
            initialZoom: 15,
            myLocationEnabled: false,
            onReady: (bridge: MapBridge) => {
              this.handleMapReady(bridge);
            },
            onCameraIdle: (bbox: number[], zoom: number) => {
            },
            onTerritoryClick: (id: string) => {
            },
            onUserDrag: () => {
            }
          })
          // 落印第一段：纸色蒙版盖上，轨迹随之淡出。
          Rect()
            .width('100%')
            .height('100%')
            .fill(this.tokens().surface)
            .opacity(this.stampWash * 0.32)
            .hitTestBehavior(HitTestMode.None)
        }
        .width('100%')
        .layoutWeight(1)

        Column() {
          this.resultBody()
        }
        .width('100%')
        .backgroundColor(this.tokens().surface)
        .borderRadius({ topLeft: Metric.SHEET_RADIUS, topRight: Metric.SHEET_RADIUS })
        .border({ width: { top: 1 }, color: this.tokens().line })
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.tokens().surface)
    }
    .hideTitleBar(true)
    .backgroundColor(this.tokens().surface)
    .onBackPressed(() => {
      this.complete();
      return true;
    })
  }
}
