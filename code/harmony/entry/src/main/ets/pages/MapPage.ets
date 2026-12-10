import { common } from '@kit.AbilityKit';
import { ApiClient } from '../services/ApiClient';
import { ActiveWorkout, AppStore } from '../services/AppStore';
import { AppConfig } from '../services/Config';
import { GeoFix, LocationService } from '../services/LocationService';
import { Nav } from '../services/Nav';
import { TerritoryService } from '../services/TerritoryService';
import { BattleMapStore } from '../services/BattleMapStore';
import { BattleBridge } from '../services/BattleBridge';
import { SyncService } from '../services/SyncService';
import { EmblemItem } from '../services/ApiModels';
import { Tracker } from '../services/Tracker';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { Geo } from '../common/Geo';
import { TrackPolicy } from '../common/SportConfig';
import { FontSize, Metrics as Metric, Palette, Space, ThemeTokens } from '../common/Theme';
import { LayerSummary, Sport, Territory } from '../common/Types';
import { Events, EventBus } from '../utils/EventBus';
import { AppError, Logger } from '../utils/Logger';
import { MapBridge, MapCanvas } from '../components/MapCanvas';
import { AppText } from '../components/AppText';
import { AppIcon } from '../components/AppIcon';
import { PrimaryButton } from '../components/PrimaryButton';
import { SportSegmented } from '../components/SportSegmented';
import { TerritorySheet } from '../components/TerritorySheet';
import { HamburgerButton } from '../components/HamburgerButton';
import { ThemeService } from '../services/ThemeService';
import { Ui31 } from '../common/Ui31';

const TAG: string = 'MapPage';
const SCRIM: string = '#66000000';

/**
 * 地图页：运动分段、领地地图、摘要卡、开始 / 继续按钮、进行中条。
 * 开始确认、定位说明、后台说明与领地详情都以页面内弹层实现（不用 bindSheet）。
 */
@Component
export struct MapPage {
  @Prop @Watch('onVisibleChanged') visible: boolean = true;
  /** 通知页 / 记录页写入的落点运动层；变化时立即尝试落到地图。 */
  @StorageLink('focusSport') @Watch('onFocusSportChanged') focusSportSignal: string = '';

  @State sport: Sport = Sport.Run;
  @State layer: LayerSummary = new LayerSummary();
  /** 当前运动层在城市榜的名次；0 表示未知或未上榜。 */
  @State rank: number = 0;
  @State unread: number = 0;
  @State hasActive: boolean = false;
  @State activeSport: Sport = Sport.Run;
  @State activeDurationS: number = 0;
  @State hintClosed: boolean = false;
  @State loading: boolean = false;
  @State loadFailed: boolean = false;
  @State permissionDenied: boolean = false;
  @State showPermissionSheet: boolean = false;
  @State showStartSheet: boolean = false;
  @State showBackgroundSheet: boolean = false;
  @State signalWeak: boolean = false;
  @State starting: boolean = false;
  @State locating: boolean = false;
  @State scaleLabel: string = '200 m';
  @State scaleWidthVp: number = 64;
  @State sheetVisible: boolean = false;
  @State sheetTerritory: Territory = new Territory();
  @State emblems: EmblemItem[] = [];
  @StorageLink('settings.changeLayer') changesOn: boolean = false;
  @StorageLink('settings.mapLabels') mapLabelsOn: boolean = true;
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State menuOpen: boolean = false;
  @State legendVisible: boolean = true;
  /** 没网时在地图顶部说明：地图要网络，记录照常。 */
  @State offline: boolean = false;
  @State sheetExpanded: boolean = false;
  @StorageLink('appearance.noticeSeen') noticeSeen: boolean = false;
  @State showThemeNotice: boolean = false;

  private bridge: MapBridge | null = null;
  private loadTimer: number = -1;
  private loadSeq: number = 0;
  private zoom: number = AppConfig.DEFAULT_ZOOM;
  private lastBbox: number[] | null = null;
  private lastTruncated: boolean = false;
  private rankSeq: number = 0;
  private sheetSeq: number = 0;
  /** 开始流程（权限申请、弹层、启动）互斥，避免系统弹窗期间重复点按。 */
  private flowBusy: boolean = false;
  private applyingFocus: boolean = false;
  /** 首次进入地图是否已经尝试把相机放到当前位置。 */
  private initialLocateAttempted: boolean = false;
  /** 权限说明弹层的来源：start（开始运动）或 locate（定位）。 */
  private permissionIntent: string = 'start';
  /** 地图页在前台时每 8 s 拉一次当前定位；用户拖动地图后暂停自动跟随。 */
  private followCurrent: boolean = true;
  private locationTimer: number = -1;
  private locationRefreshing: boolean = false;
  /** 运动中跟着 Tracker 的最新点推镜头；这里记上一次推过的位置，避免每 500 ms 都推。 */
  private lastFollowActiveLat: number = 0;
  private lastFollowActiveLng: number = 0;

  aboutToAppear(): void {
    const store = AppStore.get();
    this.sport = store.selectedSport;
    this.hintClosed = this.readHintClosed();
    this.syncFromStore();
    this.refreshRank();
    this.loadEmblems();
    EventBus.on(Events.ME, this.onMeChanged);
    EventBus.on(Events.LAYERS, this.onLayersChanged);
    EventBus.on(Events.WORKOUT, this.onWorkoutChanged);
    EventBus.on(Events.TERRITORIES, this.onTerritoriesChanged);
    EventBus.on(Events.NOTIFICATIONS, this.onUnreadChanged);
    EventBus.on(Events.APP_FOREGROUND, this.onAppForeground);
    EventBus.on(Events.NETWORK, this.onNetworkChanged);
    this.offline = !SyncService.get().isOnline();
    if (this.visible) {
      this.startLocationWatch();
    }
    if (!this.noticeSeen && AppStorage.get<boolean>('onboardingDone') === true) {
      this.showThemeNotice = true;
    }
  }

  aboutToDisappear(): void {
    this.stopLocationWatch();
    if (this.loadTimer >= 0) {
      clearTimeout(this.loadTimer);
      this.loadTimer = -1;
    }
    EventBus.off(Events.ME, this.onMeChanged);
    EventBus.off(Events.LAYERS, this.onLayersChanged);
    EventBus.off(Events.WORKOUT, this.onWorkoutChanged);
    EventBus.off(Events.TERRITORIES, this.onTerritoriesChanged);
    EventBus.off(Events.NOTIFICATIONS, this.onUnreadChanged);
    EventBus.off(Events.APP_FOREGROUND, this.onAppForeground);
    EventBus.off(Events.NETWORK, this.onNetworkChanged);
    this.bridge = null;
  }

  private onNetworkChanged = (payload: string): void => {
    this.offline = payload !== 'online';
  };

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  /** 从后台回来：地图蓝点/中心可能停在旧位置，重新拉一次当前定位。 */
  private onAppForeground = (payload: string): void => {
    if (!this.visible) {
      return;
    }
    this.startLocationWatch();
    if (this.bridge !== null) {
      this.bridge.setMyLocationEnabled(true);
    }
    this.locate();
  };

  private startLocationWatch(): void {
    if (this.locationTimer >= 0) {
      return;
    }
    this.refreshCurrentLocation();
    this.locationTimer = setInterval(() => {
      this.refreshCurrentLocation();
    }, 8000);
  }

  private stopLocationWatch(): void {
    if (this.locationTimer >= 0) {
      clearInterval(this.locationTimer);
      this.locationTimer = -1;
    }
  }

  /** 运动进行中交给 Tracker 订阅；地图空闲时才做低频定位刷新。 */
  private refreshCurrentLocation(): void {
    if (!this.visible || this.locating || this.locationRefreshing ||
      AppStore.get().active !== null) {
      return;
    }
    this.locationRefreshing = true;
    const run = async (): Promise<void> => {
      try {
        const fix = await LocationService.get().getCurrentFix(5000);
        if (fix === null || !LocationService.isUsableFix(fix)) {
          return;
        }
        if (this.bridge !== null && this.visible && this.followCurrent) {
          this.bridge.moveTo(fix.lat, fix.lng, 17, true);
        }
      } catch (error) {
        Logger.warn(TAG, 'current location refresh failed');
      } finally {
        this.locationRefreshing = false;
      }
    };
    run();
  }

  private onUserDrag(): void {
    this.followCurrent = false;
  }

  /** 城市榜名次。摘要卡右侧展示“全市 第 N”，失败时退回块数。 */
  private refreshRank(): void {
    const seq = ++this.rankSeq;
    const sport = this.sport;
    const city = AppStore.get().city === null ? '' : AppStore.get().city as string;
    const run = async (): Promise<void> => {
      try {
        const response = await ApiClient.get().leaderboard(sport, 'city', city);
        if (seq === this.rankSeq && sport === this.sport) {
          this.rank = response.me === null ? 0 : response.me.rank;
        }
      } catch (error) {
        Logger.warn(TAG, 'rank failed ' + JSON.stringify(error));
      }
    };
    run();
  }

  private onVisibleChanged(): void {
    if (!this.visible) {
      this.stopLocationWatch();
      return;
    }
    this.startLocationWatch();
    this.syncFromStore();
    this.refreshRank();
    this.redrawTerritories();
    this.applyFocus();
    if (this.bridge === null) {
      return;
    }
    const box = this.bridge.viewport();
    if (box !== null) {
      this.lastBbox = box;
      this.scheduleLoad(box, this.zoom);
    }
  }

  private onFocusSportChanged(): void {
    if (this.focusSportSignal.length === 0) {
      return;
    }
    this.applyFocus();
  }

  private onMeChanged = (payload: string): void => {
    this.syncFromStore();
    this.applyFocus();
  };

  private onLayersChanged = (payload: string): void => {
    this.syncFromStore();
  };

  private onUnreadChanged = (payload: string): void => {
    this.unread = AppStore.get().unreadNotifications;
    this.applyFocus();
  };

  private onWorkoutChanged = (payload: string): void => {
    const store = AppStore.get();
    this.hasActive = store.active !== null;
    if (store.active !== null) {
      this.activeSport = store.active.sport;
      this.activeDurationS = store.active.durationS;
      this.followActiveFix(store.active);
    }
  };

  /**
   * 运动进行中，地图页也要跟着人走。
   * 这里直接吃 Tracker 推来的最新点，不再另开一次定位请求。
   */
  private followActiveFix(active: ActiveWorkout): void {
    if (!this.visible || this.bridge === null || !this.followCurrent || !active.hasFix) {
      return;
    }
    let moved = Number.MAX_VALUE;
    if (this.lastFollowActiveLat !== 0 || this.lastFollowActiveLng !== 0) {
      moved = Geo.distance(this.lastFollowActiveLat, this.lastFollowActiveLng,
        active.lastLat, active.lastLng);
      if (moved < 4) {
        return;
      }
    }
    // 小步直接搬镜头，大步（切回前台、丢过定位）才做动画。
    this.bridge.moveTo(active.lastLat, active.lastLng, this.zoom, moved > 60);
    this.lastFollowActiveLat = active.lastLat;
    this.lastFollowActiveLng = active.lastLng;
  }

  private onTerritoriesChanged = (payload: string): void => {
    const store = AppStore.get();
    this.redrawTerritories();
    this.applyFocus();
    this.loadFailed = false;
    const truncated = store.territoriesTruncated;
    if (truncated && !this.lastTruncated) {
      this.toast(Copy.territoriesTruncated());
    }
    this.lastTruncated = truncated;
  };

  private syncFromStore(): void {
    const store = AppStore.get();
    if (store.active !== null && store.selectedSport !== store.active.sport) {
      // 运动层的类型在开始后锁定，地图跟随进行中的那一层。
      store.selectSport(store.active.sport);
    }
    if (store.selectedSport !== this.sport) {
      this.sport = store.selectedSport;
      this.hintClosed = this.readHintClosed();
    }
    this.layer = store.layer(this.sport);
    this.unread = store.unreadNotifications;
    this.hasActive = store.active !== null;
    if (store.active !== null) {
      this.activeSport = store.active.sport;
      this.activeDurationS = store.active.durationS;
    }
  }

  private toast(message: string): void {
    try {
      this.getUIContext().getPromptAction().showToast({ message: message, duration: 2000 });
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  private hintKey(): string {
    return 'hintClosed.' + this.sport;
  }

  private cityLine(): string {
    const city = AppStore.get().city;
    const name = city === null ? '' : city as string;
    return name.length > 0 ? '圈地运动 · ' + name : '圈地运动';
  }

  private readHintClosed(): boolean {
    return AppStorage.get<boolean>(this.hintKey()) === true;
  }

  private closeHint(): void {
    this.hintClosed = true;
    AppStorage.setOrCreate<boolean>(this.hintKey(), true);
  }

  private ownUserId(): string {
    const user = AppStore.get().user;
    return user === null ? '' : user.id;
  }

  private redrawTerritories(): void {
    if (this.bridge === null) {
      return;
    }
    this.bridge.drawTerritories(AppStore.get().territories, this.sport, this.ownUserId());
  }

  /** 通知页写入的落点运动层（AppStorage.focusSport）。 */
  private focusSportFromStorage(): Sport | null {
    const value = AppStorage.get<string>('focusSport');
    if (value === undefined || value.length === 0) {
      return null;
    }
    if (value === 'ride') {
      return Sport.Ride;
    }
    if (value === 'walk') {
      return Sport.Walk;
    }
    if (value === 'run') {
      return Sport.Run;
    }
    return null;
  }

  /** 通知点按或结算完成后，把相机框到目标几何上。不可见时保留，切回地图再框。 */
  private applyFocus(): void {
    if (!this.visible || this.bridge === null || this.applyingFocus) {
      return;
    }
    this.applyingFocus = true;
    try {
      const store = AppStore.get();
      const focusSport = this.focusSportFromStorage();
      let sportChanged = false;
      if (focusSport !== null) {
        AppStorage.setOrCreate<string>('focusSport', '');
        AppStorage.delete('focusBbox');
        if (focusSport !== this.sport) {
          store.selectSport(focusSport);
          this.sport = focusSport;
          this.layer = store.layer(focusSport);
          this.hintClosed = this.readHintClosed();
          this.loadFailed = false;
          this.lastTruncated = false;
          sportChanged = true;
        }
      } else if (store.selectedSport !== this.sport) {
        this.sport = store.selectedSport;
        this.layer = store.layer(this.sport);
        this.hintClosed = this.readHintClosed();
        sportChanged = true;
      }
      if (sportChanged) {
        this.rank = 0;
        this.refreshRank();
        this.redrawTerritories();
      }
      const focus = store.focusGeometry;
      if (focus === null) {
        if (sportChanged) {
          this.loadCurrentViewport();
        }
        return;
      }
      this.refreshRank();
      this.bridge.fitGeometry(focus, 96);
      store.focusGeometry = null;
      // fit 之后相机会移动，先按目标范围补一次查询，避免新领地要等下一次 idle 才出现。
      const box = Geo.bboxOfGeometry(focus);
      const zoom = this.zoom > 14 ? this.zoom : 14;
      this.loadTerritories(box, zoom);
    } finally {
      this.applyingFocus = false;
    }
  }

  private handleMapReady(bridge: MapBridge): void {
    this.bridge = bridge;
    this.updateScale();
    this.redrawTerritories();
    if (this.changesOn) {
      this.loadChangeLayer();
    }
    const box = bridge.viewport();
    if (box !== null) {
      this.lastBbox = box;
      this.drawCachedThenLoad(box, this.zoom);
    }
    this.centerOnLocationOnce();
  }

  /**
   * 首次进入地图时默认显示当前位置。
   * 没有授权 / 没有定位时保持默认地图中心，不主动弹系统权限，等用户点“定位”。
   */
  private async centerOnLocationOnce(): Promise<void> {
    if (this.initialLocateAttempted) {
      return;
    }
    this.initialLocateAttempted = true;
    let granted = false;
    try {
      granted = await LocationService.get().hasForegroundPermission();
    } catch (error) {
      granted = false;
    }
    if (!granted) {
      return;
    }
    let fix: GeoFix | null = null;
    try {
      // 旧实现先 getLastFix，缓存可能是半小时前的位置；改为优先新鲜点。
      fix = await LocationService.get().getFreshFix(10000, 6000);
    } catch (error) {
      fix = null;
    }
    if (fix === null || !LocationService.isUsableFix(fix) || this.bridge === null) {
      return;
    }
    this.followCurrent = true;
    this.bridge.moveTo(fix.lat, fix.lng, 17, false);
  }

  private async drawCachedThenLoad(box: number[] | null, zoom: number): Promise<void> {
    try {
      await TerritoryService.get().drawCached(this.sport);
    } catch (error) {
      Logger.warn(TAG, 'drawCached failed');
    }
    this.redrawTerritories();
    const store = AppStore.get();
    // 有通知 / 结算落点时，先框目标，不要再用旧视野覆盖。
    if (store.focusGeometry !== null || this.focusSportFromStorage() !== null ||
      store.selectedSport !== this.sport) {
      this.applyFocus();
      return;
    }
    if (box !== null) {
      await this.loadTerritories(box, zoom);
    }
  }

  private onCameraIdle(bbox: number[], zoom: number): void {
    this.zoom = zoom;
    this.lastBbox = bbox;
    this.updateScale();
    this.scheduleLoad(bbox, zoom);
  }

  /** 选一个好看的比例尺距离，并按当前米/像素算线长。 */
  private updateScale(): void {
    const bridge = this.bridge;
    if (bridge === null) {
      return;
    }
    const mpp = bridge.metersPerPixel();
    if (!(mpp > 0)) {
      return;
    }
    const targetM = mpp * vp2px(64);
    const choices: number[] = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
    let chosen = choices[0];
    for (const value of choices) {
      if (value <= targetM) {
        chosen = value;
      } else {
        break;
      }
    }
    this.scaleLabel = Format.distance(chosen);
    this.scaleWidthVp = px2vp(chosen / mpp);
  }

  private scheduleLoad(bbox: number[], zoom: number): void {
    if (this.loadTimer >= 0) {
      clearTimeout(this.loadTimer);
    }
    this.loadTimer = setTimeout(() => {
      this.loadTimer = -1;
      this.loadTerritories(bbox, zoom);
    }, 300);
  }

  private async loadTerritories(bbox: number[] | null, zoom: number): Promise<void> {
    if (bbox === null || bbox.length !== 4) {
      Logger.warn(TAG, 'territory load skipped: empty viewport');
      return;
    }
    const seq = ++this.loadSeq;
    this.loading = true;
    Logger.info(TAG, 'territory load start sport=' + this.sport.toString() + ' zoom=' + zoom.toFixed(2) +
      ' bbox=' + bbox.join(',') + ' seq=' + seq.toString());
    try {
      await TerritoryService.get().load(this.sport, bbox, zoom);
      const count: number = AppStore.get().territories.length;
      Logger.info(TAG, 'territory load ok count=' + count.toString() + ' seq=' + seq.toString());
      if (seq === this.loadSeq) {
        this.loadFailed = false;
        this.redrawTerritories();
      }
    } catch (error) {
      if (seq === this.loadSeq) {
        this.loadFailed = true;
      }
      Logger.warn(TAG, 'territory load failed ' + JSON.stringify(error));
    } finally {
      if (seq === this.loadSeq) {
        this.loading = false;
      }
    }
  }

  private async loadCurrentViewport(): Promise<void> {
    if (this.bridge === null) {
      return;
    }
    const box = this.bridge.viewport();
    if (box === null) {
      return;
    }
    this.lastBbox = box;
    await this.loadTerritories(box, this.zoom);
  }

  private onSportChange(next: Sport): void {
    if (this.hasActive || AppStore.get().active !== null) {
      this.toast(Copy.sportLocked());
      return;
    }
    if (next === this.sport) {
      return;
    }
    const store = AppStore.get();
    store.selectSport(next);
    this.sport = next;
    this.layer = store.layer(next);
    this.hintClosed = this.readHintClosed();
    this.rank = 0;
    this.refreshRank();
    this.loadFailed = false;
    this.lastTruncated = false;
    if (this.sheetVisible) {
      this.closeSheet();
    }
    if (this.bridge !== null) {
      this.bridge.clearPreview();
      const none: Territory[] = [];
      this.bridge.drawTerritories(none, next, this.ownUserId());
    }
    let box: number[] | null = null;
    if (this.bridge !== null) {
      box = this.bridge.viewport();
    }
    this.lastBbox = box;
    this.drawCachedThenLoad(box, this.zoom);
  }

  private openLeaderboard(): void {
    Nav.params.sport = this.sport;
    Nav.params.sportProvided = true;
    Nav.push(Nav.LEADERBOARD);
  }

  private async openWorkout(): Promise<void> {
    if (this.flowBusy) {
      return;
    }
    this.flowBusy = true;
    try {
      if (AppStore.get().active === null) {
        try {
          await Tracker.get().restoreIfNeeded();
        } catch (error) {
          Logger.warn(TAG, 'restoreIfNeeded failed');
        }
      }
      if (AppStore.get().active === null) {
        this.toast('没有正在进行的运动');
        return;
      }
      Nav.push(Nav.WORKOUT);
    } finally {
      this.flowBusy = false;
    }
  }

  private async locate(): Promise<void> {
    if (this.locating) {
      return;
    }
    this.locating = true;
    try {
      let granted = false;
      try {
        granted = await LocationService.get().hasForegroundPermission();
      } catch (error) {
        granted = false;
      }
      if (!granted) {
        this.permissionIntent = 'locate';
        this.permissionDenied = false;
        this.showPermissionSheet = true;
        return;
      }
      this.permissionDenied = false;
      let fix: GeoFix | null = null;
      try {
        fix = await LocationService.get().getFreshFix(10000, 6000);
      } catch (error) {
        fix = null;
      }
      if (fix === null || !LocationService.isUsableFix(fix)) {
        this.toast('还没有拿到有效定位');
        return;
      }
      if (this.bridge !== null) {
        this.followCurrent = true;
        this.bridge.moveTo(fix.lat, fix.lng, 17, true);
      }
    } finally {
      this.locating = false;
    }
  }

  private async onStartTap(): Promise<void> {
    if (this.starting || this.flowBusy) {
      return;
    }
    if (AppStore.get().active !== null) {
      await this.openWorkout();
      return;
    }
    await this.checkBeforeStart();
  }

  private async checkBeforeStart(): Promise<void> {
    let granted = false;
    try {
      granted = await LocationService.get().hasForegroundPermission();
    } catch (error) {
      granted = false;
    }
    if (!granted) {
      this.permissionDenied = false;
      this.permissionIntent = 'start';
      this.showPermissionSheet = true;
      return;
    }
    this.permissionDenied = false;
    await this.openStartSheet();
  }

  private async openStartSheet(): Promise<void> {
    let enabled = true;
    try {
      enabled = await LocationService.get().isLocationEnabled();
    } catch (error) {
      enabled = true;
    }
    if (!enabled) {
      this.permissionDenied = true;
      this.toast('系统定位没有打开，请到系统设置里打开');
      return;
    }
    let weak = true;
    try {
      const fix = await LocationService.get().getLastFix();
      weak = fix === null || fix.accuracy > TrackPolicy.MAX_ACCURACY_M;
    } catch (error) {
      weak = true;
    }
    this.signalWeak = weak;
    this.showStartSheet = true;
  }

  private async requestForeground(): Promise<void> {
    if (this.flowBusy) {
      return;
    }
    this.flowBusy = true;
    this.showPermissionSheet = false;
    let granted = false;
    try {
      const context = getContext(this) as common.UIAbilityContext;
      granted = await LocationService.get().requestForegroundPermission(context);
    } catch (error) {
      Logger.warn(TAG, 'requestForegroundPermission failed');
      granted = false;
    } finally {
      this.flowBusy = false;
    }
    if (!granted) {
      this.permissionDenied = true;
      this.toast(Copy.locationDenied());
      return;
    }
    this.permissionDenied = false;
    if (this.permissionIntent === 'locate') {
      this.permissionIntent = 'start';
      await this.locate();
      return;
    }
    await this.openStartSheet();
  }

  private async onStartConfirmed(): Promise<void> {
    if (this.signalWeak || this.starting || this.flowBusy) {
      return;
    }
    this.flowBusy = true;
    this.showStartSheet = false;
    try {
      const granted = AppStorage.get<boolean>('bg.permissionGranted') === true;
      if (granted) {
        await this.doStart(true);
        return;
      }
      const asked = AppStorage.get<boolean>('bg.permissionAsked') === true;
      if (asked) {
        await this.doStart(false);
        return;
      }
      this.showBackgroundSheet = true;
    } finally {
      this.flowBusy = false;
    }
  }

  private async allowBackgroundAndStart(): Promise<void> {
    if (this.starting || this.flowBusy) {
      return;
    }
    this.flowBusy = true;
    try {
      let granted = false;
      try {
        const context = getContext(this) as common.UIAbilityContext;
        granted = await LocationService.get().requestBackgroundPermission(context);
      } catch (error) {
        Logger.warn(TAG, 'requestBackgroundPermission failed');
        granted = false;
      }
      AppStorage.setOrCreate<boolean>('bg.permissionAsked', true);
      AppStorage.setOrCreate<boolean>('bg.permissionGranted', granted);
      this.showBackgroundSheet = false;
      if (!granted) {
        this.toast(Copy.backgroundOnlyForeground());
      }
      await this.doStart(granted);
    } finally {
      this.flowBusy = false;
    }
  }

  private async startForegroundOnly(): Promise<void> {
    if (this.starting || this.flowBusy) {
      return;
    }
    this.flowBusy = true;
    try {
      AppStorage.setOrCreate<boolean>('bg.permissionAsked', true);
      AppStorage.setOrCreate<boolean>('bg.permissionGranted', false);
      this.showBackgroundSheet = false;
      await this.doStart(false);
    } finally {
      this.flowBusy = false;
    }
  }

  private async doStart(allowBackground: boolean): Promise<void> {
    if (this.starting) {
      return;
    }
    this.starting = true;
    try {
      await Tracker.get().start(this.sport, allowBackground);
      if (AppStore.get().active === null) {
        this.toast('这次运动没有开始，请稍后再试');
        return;
      }
      this.permissionDenied = false;
      this.showStartSheet = false;
      this.showBackgroundSheet = false;
      this.syncFromStore();
      Nav.push(Nav.WORKOUT);
    } catch (error) {
      Logger.error(TAG, 'tracker start failed');
      let message = '这次运动没有开始，请稍后再试';
      if (error instanceof AppError) {
        message = error.code === 'SESSION_ACTIVE' ? '还有一次运动没有结束' : error.message;
      }
      this.toast(message);
    } finally {
      this.starting = false;
    }
  }

  private async openTerritory(id: string): Promise<void> {
    this.sheetSeq++;
    const token = this.sheetSeq;
    let cached: Territory | null = null;
    for (const item of AppStore.get().territories) {
      if (item.id === id) {
        cached = item;
        break;
      }
    }
    if (cached !== null) {
      this.sheetTerritory = cached;
      this.sheetVisible = true;
    }
    try {
      const detail = await TerritoryService.get().detail(id);
      if (token !== this.sheetSeq) {
        return;
      }
      if (detail !== null) {
        this.sheetTerritory = detail;
        this.sheetVisible = true;
      }
    } catch (error) {
      if (token === this.sheetSeq && cached === null) {
        this.toast(Copy.territoryGone());
      }
    }
  }

  private closeSheet(): void {
    this.sheetSeq++;
    this.sheetVisible = false;
    this.sheetExpanded = false;
  }

  private requestAbandon(id: string): void {
    const sport = this.sheetTerritory.sport;
    AlertDialog.show({
      title: '放弃这块领地',
      message: Copy.abandon(sport),
      primaryButton: {
        value: '留下',
        action: () => {
        }
      },
      secondaryButton: {
        value: '放弃',
        fontColor: ThemeService.tokens().danger,
        action: () => {
          this.doAbandon(id);
        }
      }
    });
  }

  private loadChangeLayer(): void {
    const run = async (): Promise<void> => {
      try {
        const response = await ApiClient.get().changes(this.sport);
        if (this.bridge !== null) {
          this.bridge.drawChanges(response.items);
        }
      } catch (error) {
        Logger.warn(TAG, 'load changes failed ' + JSON.stringify(error));
        this.toast('变化图层没有加载');
      }
    };
    run();
  }

  private toggleChanges(): void {
    if (this.bridge === null) {
      return;
    }
    if (this.changesOn) {
      this.bridge.clearChanges();
      this.changesOn = false;
      return;
    }
    this.changesOn = true;
    this.loadChangeLayer();
  }

  private loadEmblems(): void {
    const run = async (): Promise<void> => {
      try {
        const passport = await ApiClient.get().passport();
        this.emblems = passport.emblems;
      } catch (error) {
        Logger.warn(TAG, 'load emblems failed ' + JSON.stringify(error));
      }
    };
    run();
  }

  private async setEmblem(id: string, emblem: string): Promise<Territory> {
    const updated = await TerritoryService.get().setEmblem(id, emblem);
    this.sheetTerritory = updated;
    const list = AppStore.get().territories;
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].id === updated.id) {
        list[i] = updated;
      }
    }
    AppStore.get().setTerritories(list, AppStore.get().territoriesTruncated);
    this.redrawTerritories();
    return updated;
  }

  private openChronicle(id: string): void {
    Nav.params.territoryId = id;
    Nav.push(Nav.CHRONICLE);
  }

  private openBattleReport(id: string): void {
    Nav.params.territoryId = id;
    Logger.info(TAG, 'battle report tap id=' + id);
    // 先把当前地图拍下来，战报卡里可选地把真实地图裁进领地轮廓。
    const run = async (): Promise<void> => {
      BattleMapStore.put(null);
      await this.captureForBattleReport(id);
      Nav.push(Nav.BATTLE_REPORT);
    };
    run();
  }

  private async captureForBattleReport(id: string): Promise<void> {
    const bridge = this.bridge;
    Logger.info(TAG, 'battle map capture start id=' + id + ' bridge=' + (bridge !== null).toString());
    if (bridge === null) {
      Logger.warn(TAG, 'battle map capture skipped: map not ready');
      return;
    }
    const list = AppStore.get().territories;
    let territory: Territory | null = null;
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].id === id) {
        territory = list[i];
        break;
      }
    }
    if (territory === null) {
      // 从地籍弹层进入时当前视野可能没有这块地（AppStore 为空），按 id 取一次详情。
      try {
        territory = await TerritoryService.get().detail(id);
      } catch (error) {
        Logger.warn(TAG, 'battle map capture skipped: territory detail failed ' + JSON.stringify(error));
        return;
      }
    }
    // 先把这块地完整放进视野，否则截到的图里轮廓有一半在屏幕外，裁出来是黑的。
    // 镜头动画不定长：等 cameraIdle，最多 3 次（每次失败再 fit 一次），不再固定等待。
    for (let attempt = 0; attempt < 3; attempt += 1) {
      bridge.fitGeometry(territory.geometry, 120 + attempt * 24);
      const idle: boolean = await bridge.waitForCameraIdle(1500);
      if (!idle) {
        Logger.warn(TAG, 'battle map camera idle timeout attempt=' + attempt.toString());
        await new Promise<void>((resolve) => {
          setTimeout(() => {
            resolve();
          }, 300);
        });
      }
      const capture = await bridge.captureTerritory(Geo.outerRing(territory.geometry));
      if (capture !== null) {
        BattleMapStore.put(capture);
        await new BattleBridge().prepareMap();
        Logger.info(TAG, 'battle map capture ok attempt=' + attempt.toString());
        return;
      }
      Logger.warn(TAG, 'battle map capture retry attempt=' + attempt.toString());
      await new Promise<void>((resolve) => {
        setTimeout(() => {
          resolve();
        }, 300);
      });
    }
    BattleMapStore.put(null);
    Logger.warn(TAG, 'battle map capture failed after retries');
  }

  private async renameTerritory(id: string, name: string): Promise<Territory> {
    const updated = await TerritoryService.get().rename(id, name);
    this.sheetTerritory = updated;
    const list = AppStore.get().territories;
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].id === updated.id) {
        list[i] = updated;
      }
    }
    AppStore.get().setTerritories(list, AppStore.get().territoriesTruncated);
    this.redrawTerritories();
    return updated;
  }

  private async doAbandon(id: string): Promise<void> {
    try {
      await TerritoryService.get().abandon(id);
      this.closeSheet();
      this.syncFromStore();
      this.toast('已放弃');
      await this.loadCurrentViewport();
    } catch (error) {
      Logger.warn(TAG, 'abandon failed');
      let message = '放弃没有完成，请稍后再试';
      if (error instanceof AppError) {
        message = error.message;
      }
      this.toast(message);
    }
  }

  @Builder
  header() {
    Row() {
      AppText({ text: '圈地运动', role: 'h2', color: this.tokens().text, maxLinesValue: 1 })
      Blank()
      if (this.loading) {
        LoadingProgress()
          .width(20)
          .height(20)
          .color(this.tokens().layer(this.sport))
          .margin({ right: Space.S })
      }
      HamburgerButton({
        open: this.menuOpen,
        onToggle: () => {
          this.menuOpen = !this.menuOpen;
        }
      })
      Stack({ alignContent: Alignment.TopEnd }) {
        AppIcon({ name: 'bell', iconSize: 22, color: this.tokens().textSecondary })
          .width(Metric.TOUCH_MIN)
          .height(Metric.TOUCH_MIN)
        if (this.unread > 0) {
          Row()
            .width(8)
            .height(8)
            .borderRadius(4)
            .backgroundColor(this.tokens().layer(this.sport))
            .margin({ top: 10, right: 8 })
        }
      }
      .width(Metric.TOUCH_MIN)
      .height(Metric.TOUCH_MIN)
      .accessibilityText('通知')
      .onClick(() => {
        Nav.push(Nav.NOTIFICATIONS);
      })
      AppIcon({ name: 'locate', iconSize: 22, color: this.tokens().textSecondary })
        .width(Metric.TOUCH_MIN)
        .height(Metric.TOUCH_MIN)
        .margin({ right: Space.XS })
        .accessibilityText('定位')
        .onClick(() => {
          this.locate();
        })
    }
    .width('100%')
    .constraintSize({ minHeight: 56 })
    .padding({ left: Space.PAGE, right: Space.S, top: Space.XS, bottom: Space.XS })
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  toolTray() {
    Column({ space: 2 }) {
      Row() {
        Text('地图工具')
          .fontSize(FontSize.CAPTION)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().text)
        Blank()
        Text('轻点外部关闭')
          .fontSize(FontSize.MICRO)
          .fontColor(this.tokens().textTertiary)
      }
      .width('100%')
      .height(30)
      .padding({ left: 8, right: 8 })
      Row() {
        AppText({ text: '图例', role: 'bodySmall', color: this.tokens().text })
        Blank()
        AppText({ text: this.legendVisible ? '开' : '关', role: 'caption', color: this.tokens().textSecondary })
      }
      .width('100%')
      .height(44)
      .padding({ left: 8, right: 8 })
      .onClick(() => {
        this.legendVisible = !this.legendVisible;
      })
      Row() {
        AppText({ text: '变化图层', role: 'bodySmall', color: this.tokens().text })
        Blank()
        AppText({ text: this.changesOn ? '开' : '关', role: 'caption', color: this.tokens().textSecondary })
      }
      .width('100%')
      .height(44)
      .padding({ left: 8, right: 8 })
      .onClick(() => {
        this.toggleChanges();
      })
      Row({ space: 2 }) {
        AppText({ text: '对手雷达', role: 'bodySmall', color: this.tokens().text })
        Blank()
        AppText({ text: '3 人', role: 'caption', color: this.tokens().textSecondary })
        AppIcon({ name: 'chevronRight', iconSize: 14, color: this.tokens().textSecondary })
      }
      .width('100%')
      .height(44)
      .padding({ left: 8, right: 8 })
      .onClick(() => {
        this.menuOpen = false;
        Nav.params.sport = this.sport;
        Nav.params.bbox = this.lastBbox;
        Nav.push(Nav.OPPONENTS);
      })
      Row() {
        AppText({ text: '领地标签', role: 'bodySmall', color: this.tokens().text })
        Blank()
        AppText({ text: this.mapLabelsOn ? '开' : '关', role: 'caption', color: this.tokens().textSecondary })
      }
      .width('100%')
      .height(44)
      .padding({ left: 8, right: 8 })
      .onClick(() => {
        this.mapLabelsOn = !this.mapLabelsOn;
      })
    }
    .width(240)
    .padding({ left: 6, right: 6, top: 6, bottom: 6 })
    .borderRadius(20)
    .backgroundColor(this.tokens().isGlass()
      ? (this.tokens().dark ? ThemeTokens.rgba('#161E1A', 0.94) : ThemeTokens.rgba('#FFFFFF', 0.96))
      : this.tokens().surface)
    .borderWidth(1)
    .borderColor(this.tokens().isGlass() ? this.tokens().glassBorder : this.tokens().line)
    .shadow({
      radius: this.tokens().isGlass() ? 20 : 0,
      color: this.tokens().shadowColor,
      offsetX: 0,
      offsetY: 8
    })
    .margin({ top: 52, right: 12 })
    .accessibilityText('地图工具')
  }

  @Builder
  offlineBar() {
    Row() {
      Text(Copy.offlineMapHint())
        .fontSize(FontSize.CAPTION)
        .fontColor(this.tokens().textSecondary)
        .layoutWeight(1)
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .width('100%')
    .padding({ left: Space.M, right: Space.M, top: Space.S, bottom: Space.S })
    .borderRadius(12)
    .backgroundColor(this.tokens().surfaceSunken)
    .accessibilityText(Copy.offlineMapHint())
  }

  @Builder
  workoutBanner() {
    Row() {
      Text(Format.sportName(this.activeSport) + '正在记录 ' + Format.clock(this.activeDurationS))
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.tokens().onLayer(this.activeSport))
        .layoutWeight(1)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .width('100%')
    .height(40)
    .padding({ left: Space.M, right: Space.M })
    .borderRadius(12)
    .backgroundColor(this.tokens().layer(this.activeSport))
    .accessibilityText('打开运动中页面')
    .onClick(() => {
      this.openWorkout();
    })
  }

  @Builder
  deniedBar() {
    Row({ space: Space.S }) {
      Text(Copy.locationDenied())
        .fontSize(FontSize.CAPTION)
        .fontColor(this.tokens().text)
        .layoutWeight(1)
      Text('去设置')
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.tokens().layer(this.sport))
        .height(Metric.TOUCH_MIN)
        .padding({ left: Space.S, right: Space.S })
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.toast('请到系统设置里允许圈地运动使用定位');
        })
    }
    .width('100%')
    .height(40)
    .padding({ left: Space.M, right: Space.M })
    .borderRadius(12)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .backgroundColor(this.tokens().surface)
  }

  @Builder
  retryBar() {
    Row({ space: Space.S }) {
      Text(Copy.networkError())
        .fontSize(FontSize.CAPTION)
        .fontColor(this.tokens().text)
        .layoutWeight(1)
      Text('重试')
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.tokens().layer(this.sport))
        .height(Metric.TOUCH_MIN)
        .padding({ left: Space.S, right: Space.S })
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.loadCurrentViewport();
        })
    }
    .width('100%')
    .height(40)
    .padding({ left: Space.M, right: Space.M })
    .borderRadius(12)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .backgroundColor(this.tokens().surface)
  }

  @Builder
  summaryCard() {
    Column({ space: Space.XS }) {
      Column({ space: Space.XS }) {
        Text(Format.sportName(this.sport) + '领地')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
        if (this.layer.territoryCount > 0) {
          Row() {
            Text(Format.area(this.layer.areaM2))
              .fontSize(FontSize.DISPLAY)
              .fontWeight(FontWeight.Bold)
              .fontColor(this.tokens().text)
            Blank()
            if (this.rank > 0) {
              Text('全市 第' + this.rank)
                .fontSize(FontSize.CAPTION)
                .fontColor(this.tokens().textSecondary)
            } else {
              Text(this.layer.territoryCount + ' 块')
                .fontSize(FontSize.CAPTION)
                .fontColor(this.tokens().textSecondary)
            }
          }
          .width('100%')
          .alignItems(VerticalAlign.Bottom)
        } else {
          Text(Copy.noTerritory())
            .fontSize(FontSize.SMALL)
            .fontColor(this.tokens().textSecondary)
            .width('100%')
        }
      }
      .width('100%')
      .onClick(() => {
        this.openLeaderboard();
      })
      if (this.layer.territoryCount === 0 && !this.hintClosed) {
        Column({ space: 6 }) {
          Text(Copy.emptyMap())
            .fontSize(FontSize.CAPTION)
            .fontColor(this.tokens().textSecondary)
            .width('100%')
          Row() {
            Blank()
            Text(Copy.hintGotIt())
              .fontSize(FontSize.CAPTION)
              .fontColor(this.tokens().text)
              .padding({ left: 12, right: 12, top: 6, bottom: 6 })
              .borderRadius(14)
              .borderWidth(1)
              .borderColor(this.tokens().line)
              .onClick(() => {
                this.closeHint();
              })
          }
          .width('100%')
          .constraintSize({ minHeight: Metric.TOUCH_MIN })
          .alignItems(VerticalAlign.Center)
        }
        .width('100%')
        .margin({ top: Space.XS })
      }
    }
    .layoutWeight(1)
    .alignItems(HorizontalAlign.Start)
    .padding(Space.M)
    .borderRadius(16)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .backgroundColor(this.tokens().surface)
  }

  @Builder
  startButton() {
    Button() {
      if (this.hasActive) {
        Text('继续')
          .fontSize(FontSize.BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().onLayer(this.activeSport))
      } else {
        Text(Copy.startSport())
          .fontSize(FontSize.SMALL)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().onLayer(this.sport))
      }
    }
    .type(ButtonType.Circle)
    .width(Metric.START_BUTTON)
    .height(Metric.START_BUTTON)
    .backgroundColor(this.hasActive ? this.tokens().layer(this.activeSport) : this.tokens().layer(this.sport))
    .margin({ bottom: Space.M })
    .enabled(!this.starting)
    .opacity(this.starting ? 0.6 : 1)
    .accessibilityText(this.hasActive ? '继续' : Format.startLabel(this.sport))
    .onClick(() => {
      this.onStartTap();
    })
  }

  @Builder
  locateButton() {
    Button() {
      Row({ space: 4 }) {
        if (this.locating) {
          LoadingProgress()
            .width(16)
            .height(16)
            .color(this.tokens().layer(this.sport))
        } else {
          AppIcon({ name: 'locate', iconSize: 18, color: this.tokens().layer(this.sport) })
        }
        AppText({
          text: this.locating ? '定位中' : '定位',
          role: 'bodySmall',
          color: this.tokens().text
        })
      }
    }
    .type(ButtonType.Normal)
    .height(40)
    .padding({ left: Space.M, right: Space.M })
    .backgroundColor(this.tokens().surface)
    .borderRadius(20)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .shadow({ radius: 8, color: '#1F000000', offsetX: 0, offsetY: 2 })
    .enabled(!this.locating)
    .accessibilityText('定位到当前位置')
    .onClick(() => {
      this.locate();
    })
  }

  @Builder
  mapOverlay() {
    Column({ space: 8 }) {
      if (this.legendVisible) {
        Row({ space: 8 }) {
          Row({ space: 4 }) {
            Column()
              .width(8)
              .height(8)
              .borderRadius(4)
              .backgroundColor(this.tokens().layer(this.sport))
            Text('我的')
              .fontSize(FontSize.MICRO)
              .fontColor(this.tokens().textSecondary)
          }
          Row({ space: 4 }) {
            Column()
              .width(8)
              .height(8)
              .borderRadius(4)
              .backgroundColor(this.tokens().textSecondary)
            Text('他人')
              .fontSize(FontSize.MICRO)
              .fontColor(this.tokens().textSecondary)
          }
          Row({ space: 4 }) {
            Column()
              .width(8)
              .height(8)
              .borderRadius(4)
              .backgroundColor(ThemeService.tokens().accent)
            Text('待确认')
              .fontSize(FontSize.MICRO)
              .fontColor(this.tokens().textSecondary)
          }
        }
        .padding({ left: 8, right: 8, top: 5, bottom: 5 })
        .borderRadius(8)
        .backgroundColor(this.tokens().isGlass() ? this.tokens().glassRegular : this.tokens().surface)
      }

      Row({ space: 6 }) {
        Column()
          .width(this.scaleWidthVp)
          .height(2)
          .backgroundColor(this.tokens().text)
        Text(this.scaleLabel)
          .fontSize(FontSize.MICRO)
          .fontColor(this.tokens().textSecondary)
      }
      .alignItems(VerticalAlign.Center)

      Row({ space: 6 }) {
        Text('−')
          .fontSize(FontSize.TITLE)
          .fontColor(this.tokens().text)
          .width(32)
          .height(32)
          .textAlign(TextAlign.Center)
          .borderRadius(16)
          .backgroundColor(this.tokens().isGlass() ? this.tokens().glassRegular : this.tokens().surface)
          .onClick(() => {
            if (this.bridge !== null) {
              this.bridge.zoomBy(-1);
            }
          })
        Text('+')
          .fontSize(FontSize.TITLE)
          .fontColor(this.tokens().text)
          .width(32)
          .height(32)
          .textAlign(TextAlign.Center)
          .borderRadius(16)
          .backgroundColor(this.tokens().isGlass() ? this.tokens().glassRegular : this.tokens().surface)
          .onClick(() => {
            if (this.bridge !== null) {
              this.bridge.zoomBy(1);
            }
          })
      }
    }
    .alignItems(HorizontalAlign.Start)
    .position({ x: 16, y: 200 })
  }

  @Builder
  mapArea() {
    Stack({ alignContent: Alignment.Bottom }) {
      Stack({ alignContent: Alignment.TopStart }) {
        MapCanvas({
          initialLat: AppConfig.DEFAULT_LAT,
          initialLng: AppConfig.DEFAULT_LNG,
          initialZoom: AppConfig.DEFAULT_ZOOM,
          myLocationEnabled: true,
          onReady: (bridge: MapBridge) => {
            this.handleMapReady(bridge);
          },
          onCameraIdle: (bbox: number[], zoom: number) => {
            this.onCameraIdle(bbox, zoom);
          },
          onTerritoryClick: (id: string) => {
            this.openTerritory(id).catch((error: Object) => {
              Logger.error(TAG, 'open territory failed: ' + JSON.stringify(error));
              this.toast(Copy.territoryGone());
            });
          },
          onUserDrag: () => {
            this.onUserDrag();
          }
        })
        this.mapOverlay()
        Column({ space: Space.S }) {
          if (this.offline) {
            this.offlineBar()
          }
          if (this.hasActive) {
            this.workoutBanner()
          }
          if (this.permissionDenied) {
            this.deniedBar()
          }
          if (this.loadFailed) {
            this.retryBar()
          }
        }
        .width('100%')
        .padding({ left: Space.M, right: Space.M, top: Space.M })
        if (this.menuOpen) {
          Column()
            .width('100%')
            .height('100%')
            .backgroundColor('#00000000')
            .onClick(() => {
              this.menuOpen = false;
            })
          Column() {
            this.toolTray()
          }
          .width('100%')
          .alignItems(HorizontalAlign.End)
        }
      }
      .width('100%')
      .height('100%')

      Column() {
        this.bottomCard()
      }
      .width('100%')
      .padding({ left: Ui31.PAGE, right: Ui31.PAGE, bottom: 14 })
      .alignItems(HorizontalAlign.Start)

      Stack({ alignContent: Alignment.BottomEnd }) {
        Column() {
          this.locateButton()
        }
        .margin({ right: Space.PAGE, bottom: 210 })
      }
      .width('100%')
      .height('100%')
      .hitTestBehavior(HitTestMode.Transparent)
    }
    .width('100%')
    .layoutWeight(1)
  }

  @Builder
  permissionOverlay() {
    Column() {
      Blank()
      Text(Copy.permissionLocationTitle())
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.tokens().text)
        .width('100%')
      Text(Copy.permissionLocationBody())
        .fontSize(FontSize.SMALL)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
        .margin({ top: Space.M })
      Blank()
      PrimaryButton({
        label: '继续',
        fillColor: ThemeService.tokens().text,
        textColor: ThemeService.tokens().canvas,
        onTap: () => {
          this.requestForeground();
        }
      })
      Text('稍后')
        .fontSize(FontSize.SMALL)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
        .constraintSize({ minHeight: 48 })
        .padding({ top: 6, bottom: 6 })
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.showPermissionSheet = false;
        })
    }
    .width('100%')
    .height('100%')
    .padding({ left: Space.XL, right: Space.XL, top: 48, bottom: Space.XL })
    .backgroundColor(this.tokens().canvas)
    .transition(TransitionEffect.OPACITY.animation({ duration: 240 }))
  }

  @Builder
  startOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(SCRIM)
        .onClick(() => {
          if (!this.starting) {
            this.showStartSheet = false;
          }
        })
        .transition(TransitionEffect.OPACITY.animation({ duration: 240 }))
      Column({ space: Space.M }) {
        Text(Format.startLabel(this.sport))
          .fontSize(FontSize.TITLE)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.tokens().text)
          .width('100%')
        Text(Copy.startCondition(this.sport))
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
        Text(Copy.startTerritoryLine(this.sport))
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
        Row({ space: Space.S }) {
          Row()
            .width(8)
            .height(8)
            .borderRadius(4)
            .backgroundColor(this.signalWeak ? ThemeService.tokens().accent : this.tokens().layer(this.sport))
          Text(this.signalWeak ? Copy.signalWeak() : Copy.signalGood())
            .fontSize(FontSize.CAPTION)
            .fontColor(this.signalWeak ? ThemeService.tokens().accent : this.tokens().textSecondary)
            .layoutWeight(1)
        }
        .width('100%')
        .margin({ top: Space.XS })
        Column() {
          PrimaryButton({
            label: this.starting ? '正在开始…' : '开始',
            isEnabled: !this.signalWeak && !this.starting,
            fillColor: this.tokens().layer(this.sport),
            textColor: this.tokens().onLayer(this.sport),
            onTap: () => {
              this.onStartConfirmed();
            }
          })
        }
        .width('100%')
        .margin({ top: Space.S })
        Column() {
          PrimaryButton({
            label: '取消',
            outlined: true,
            onTap: () => {
              if (!this.starting) {
                this.showStartSheet = false;
              }
            }
          })
        }
        .width('100%')
      }
      .width('100%')
      .padding({ left: Space.XL, right: Space.XL, top: Space.XL, bottom: Space.XL })
      .backgroundColor(this.tokens().canvas)
      .borderRadius({ topLeft: Metric.SHEET_RADIUS, topRight: Metric.SHEET_RADIUS })
      .onClick(() => {
      })
      .transition(TransitionEffect.move(TransitionEdge.BOTTOM).animation({ duration: 240, curve: Curve.Friction }))
    }
    .width('100%')
    .height('100%')
    .transition(TransitionEffect.OPACITY.animation({ duration: 240 }))
  }

  @Builder
  backgroundOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(SCRIM)
        .onClick(() => {
          if (!this.starting) {
            this.showBackgroundSheet = false;
          }
        })
        .transition(TransitionEffect.OPACITY.animation({ duration: 240 }))
      Column({ space: Space.M }) {
        Text(Copy.permissionBackgroundTitle())
          .fontSize(FontSize.TITLE)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.tokens().text)
          .width('100%')
        Text(Copy.permissionBackgroundBody())
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
        Column() {
          PrimaryButton({
            label: this.starting ? '正在开始…' : '允许并开始',
            isEnabled: !this.starting,
            fillColor: this.tokens().layer(this.sport),
            textColor: this.tokens().onLayer(this.sport),
            onTap: () => {
              this.allowBackgroundAndStart();
            }
          })
        }
        .width('100%')
        .margin({ top: Space.S })
        Column() {
          PrimaryButton({
            label: '仅在打开时记录',
            isEnabled: !this.starting,
            outlined: true,
            onTap: () => {
              this.startForegroundOnly();
            }
          })
        }
        .width('100%')
      }
      .width('100%')
      .padding({ left: Space.XL, right: Space.XL, top: Space.XL, bottom: Space.XL })
      .backgroundColor(this.tokens().canvas)
      .borderRadius({ topLeft: Metric.SHEET_RADIUS, topRight: Metric.SHEET_RADIUS })
      .onClick(() => {
      })
      .transition(TransitionEffect.move(TransitionEdge.BOTTOM).animation({ duration: 240, curve: Curve.Friction }))
    }
    .width('100%')
    .height('100%')
    .transition(TransitionEffect.OPACITY.animation({ duration: 240 }))
  }

  @Builder
  territoryOverlay() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor(SCRIM)
        .onClick(() => {
          this.closeSheet();
        })
        .transition(TransitionEffect.OPACITY.animation({ duration: 240 }))
      Column() {
        Scroll() {
          TerritorySheet({
            territory: this.sheetTerritory,
            onClose: () => {
              this.closeSheet();
            },
            onAbandon: (id: string) => {
              this.requestAbandon(id);
            },
            onChronicle: (id: string) => {
              this.openChronicle(id);
            },
            onBattleReport: (id: string) => {
              this.openBattleReport(id);
            },
            emblems: this.emblems,
            onEmblem: (id: string, emblem: string): Promise<Territory> => {
              return this.setEmblem(id, emblem);
            },
            onRename: (id: string, name: string): Promise<Territory> => {
              return this.renameTerritory(id, name);
            }
          })
        }
        .width('100%')
        .height('100%')
        .scrollBar(BarState.Off)
      }
      .width('100%')
      .height(this.sheetExpanded ? '88%' : '45%')
      .backgroundColor(this.tokens().isGlass() ? this.tokens().glassThick : this.tokens().surface)
      .borderRadius({ topLeft: this.tokens().sheetRadius, topRight: this.tokens().sheetRadius })
      .clip(true)
      .animation({ duration: 260, curve: Curve.EaseOut })
      .gesture(
        PanGesture({ fingers: 1, direction: PanDirection.Vertical, distance: 12 })
          .onActionEnd((event: GestureEvent) => {
            if (event.offsetY < -36) {
              this.sheetExpanded = true;
            } else if (event.offsetY > 36) {
              if (this.sheetExpanded) {
                this.sheetExpanded = false;
              } else {
                this.closeSheet();
              }
            }
          })
      )
      .transition(TransitionEffect.move(TransitionEdge.BOTTOM).animation({ duration: 240, curve: Curve.Friction }))
    }
    .width('100%')
    .height('100%')
    .transition(TransitionEffect.OPACITY.animation({ duration: 240 }))
  }

  @Builder
  themeNoticeOverlay() {
    Column() {
      Blank()
      Column({ space: 6 }) {
        Text('新的外观：液态玻璃')
          .fontSize(FontSize.BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().text)
          .width('100%')
        Text('可在 设置 → 外观 切换，领地与记录不受影响。')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
        Row() {
          Text('去设置')
            .fontSize(FontSize.CAPTION)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.tokens().accentText)
            .height(36)
            .padding({ left: 10, right: 10 })
            .onClick(() => {
              this.showThemeNotice = false;
              this.noticeSeen = true;
              Nav.push(Nav.SETTINGS);
            })
          Blank()
          Text('知道了')
            .fontSize(FontSize.CAPTION)
            .fontColor(this.tokens().textSecondary)
            .height(36)
            .padding({ left: 10, right: 10 })
            .onClick(() => {
              this.showThemeNotice = false;
              this.noticeSeen = true;
            })
        }
        .width('100%')
      }
      .width('100%')
      .padding(14)
      .borderRadius(16)
      .backgroundColor(this.tokens().isGlass() ? this.tokens().glassThick : this.tokens().surface)
      .borderWidth(1)
      .borderColor(this.tokens().line)
      .shadow({
        radius: this.tokens().isGlass() ? 20 : 0,
        color: this.tokens().shadowColor,
        offsetX: 0,
        offsetY: 8
      })
      .margin({ left: 16, right: 16, bottom: 76 })
    }
    .width('100%')
    .height('100%')
    .hitTestBehavior(HitTestMode.Transparent)
  }

  /* ── 3.1 地图页：悬浮头部卡 + 单一底部领地卡 ───────────── */

  @Builder
  headerCard() {
    Column({ space: 10 }) {
      Row() {
        Text(this.cityLine())
          .fontSize(Ui31.T_MICRO)
          .fontWeight(FontWeight.Medium)
          .letterSpacing(2)
          .fontColor(Ui31.muted())
        Blank()
        HamburgerButton({
          open: this.menuOpen,
          onToggle: () => {
            this.menuOpen = !this.menuOpen;
          }
        })
        Stack({ alignContent: Alignment.TopEnd }) {
          AppIcon({ name: 'bell', iconSize: 20, color: Ui31.text() })
            .width(40)
            .height(40)
          if (this.unread > 0) {
            Row()
              .width(7)
              .height(7)
              .borderRadius(4)
              .backgroundColor(Ui31.primary())
              .margin({ top: 9, right: 9 })
          }
        }
        .width(40)
        .height(40)
        .accessibilityText('通知')
        .onClick(() => {
          Nav.push(Nav.NOTIFICATIONS);
        })
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Row({ space: 8 }) {
        AppText({ text: Format.sportName(this.sport) + '领地', role: 'h2', color: Ui31.text(), maxLinesValue: 1 })
        Text('本周')
          .fontSize(Ui31.T_MICRO)
          .fontWeight(FontWeight.Medium)
          .letterSpacing(1)
          .fontColor(Ui31.muted())
          .margin({ top: 6 })
        Blank()
      }
      .width('100%')
      .alignItems(VerticalAlign.Bottom)

      SportSegmented({
        current: this.sport,
        isEnabled: !this.hasActive,
        onChange: (next: Sport) => {
          this.onSportChange(next);
        },
        onBlocked: () => {
          this.toast(Copy.sportLocked());
        }
      })
    }
    .width('100%')
    .padding(14)
    .borderRadius(22)
    .backgroundColor(Ui31.surface())
    .borderWidth(1)
    .borderColor(Ui31.hairline())
    .shadow(Ui31.cardShadow())
  }

  @Builder
  bottomCard() {
    Column({ space: 10 }) {
      Row() {
        Text('累计' + Format.sportName(this.sport) + '领地')
          .fontSize(Ui31.T_MICRO)
          .fontWeight(FontWeight.Medium)
          .letterSpacing(1.6)
          .fontColor(Ui31.muted())
        Blank()
        if (this.rank > 0) {
          Text('全市 第' + this.rank.toString())
            .fontSize(Ui31.T_MICRO)
            .fontWeight(FontWeight.Medium)
            .letterSpacing(0.6)
            .fontColor(Ui31.text())
            .padding({ left: 10, right: 10, top: 4, bottom: 4 })
            .borderRadius(999)
            .backgroundColor(Ui31.sunken())
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      if (this.layer.territoryCount > 0) {
        Text(Format.area(this.layer.areaM2))
          .fontSize(Ui31.T_HERO)
          .fontWeight(FontWeight.Bold)
          .letterSpacing(-1)
          .fontColor(Ui31.ink())
          .width('100%')
          .maxLines(1)
        Text(this.layer.territoryCount.toString() + ' 块 · 收口 ' +
          this.layer.closedCount.toString() + ' 次')
          .fontSize(Ui31.T_CAPTION)
          .fontColor(Ui31.muted())
          .width('100%')
      } else {
        Text(Copy.noTerritory())
          .fontSize(Ui31.T_BODY)
          .fontColor(Ui31.text())
          .width('100%')
        Text(Copy.emptyMap())
          .fontSize(Ui31.T_CAPTION)
          .fontColor(Ui31.muted())
          .width('100%')
          .maxLines(2)
      }

      Divider()
        .color(Ui31.hairline())
        .strokeWidth(1)
        .margin({ top: 2, bottom: 2 })

      Row() {
        Text('累计得 ' + Format.area(this.layer.gainedTotalM2) + ' · ' +
          Format.distance(this.layer.distanceM))
          .fontSize(Ui31.T_MICRO)
          .fontColor(Ui31.muted())
          .layoutWeight(1)
        Button() {
          Text(this.hasActive ? '继续' : ('开始' + Format.sportName(this.sport)))
            .fontSize(Ui31.T_BODY)
            .fontWeight(FontWeight.Medium)
            .fontColor(Ui31.onPrimary())
        }
        .type(ButtonType.Normal)
        .height(52)
        .padding({ left: 26, right: 26 })
        .borderRadius(26)
        .backgroundColor(this.hasActive ? Ui31.ink() : Ui31.primary())
        .enabled(!this.starting)
        .opacity(this.starting ? 0.6 : 1)
        .accessibilityText(this.hasActive ? '继续' : Format.startLabel(this.sport))
        .onClick(() => {
          this.onStartTap();
        })
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)
    }
    .width('100%')
    .padding(16)
    .borderRadius(22)
    .backgroundColor(Ui31.surface())
    .borderWidth(1)
    .borderColor(Ui31.hairline())
    .shadow(Ui31.cardShadow())
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      Column() {
        Stack({ alignContent: Alignment.Top }) {
          this.mapArea()
          Column() {
            this.headerCard()
          }
          .width('100%')
          .padding({ left: Ui31.PAGE, right: Ui31.PAGE, top: 8 })
        }
        .width('100%')
        .layoutWeight(1)
      }
      .width('100%')
      .height('100%')

      if (this.showPermissionSheet) {
        this.permissionOverlay()
      }
      if (this.showThemeNotice && !this.showStartSheet && !this.showPermissionSheet && !this.sheetVisible) {
        this.themeNoticeOverlay()
      }
      if (this.showStartSheet) {
        this.startOverlay()
      }
      if (this.showBackgroundSheet) {
        this.backgroundOverlay()
      }
      if (this.sheetVisible) {
        this.territoryOverlay()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Ui31.paper())
  }
}
