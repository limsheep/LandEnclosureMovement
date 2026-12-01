import { emptyLayerSet, Geometry, LayerSet, LayerSummary, layerOf, MeResponse, Sport, Territory, User } from '../common/Types';
import { Events, EventBus } from '../utils/EventBus';

/** 进行中运动的界面快照。由 Tracker 写入，页面只读。 */
export class ActiveWorkout {
  sessionId: string = '';
  sport: Sport = Sport.Run;
  startedAtMs: number = 0;
  /** recording | paused */
  status: string = 'recording';
  distanceM: number = 0;
  /** 不含暂停的时长（秒）。 */
  durationS: number = 0;
  movingDurationS: number = 0;
  pointCount: number = 0;
  previewAreaM2: number = 0;
  canClose: boolean = false;
  needCloserM: number = 0;
  signalWeak: boolean = false;
  autoPaused: boolean = false;
  lastLat: number = 0;
  lastLng: number = 0;
  hasFix: boolean = false;
  /** 阈值内可收口，但面积还不够，提示文案用。 */
  closeButSmall: boolean = false;
}

/**
 * 全局只读状态。页面在 aboutToAppear 里取一次快照，订阅事件后刷新。
 * 这样避免 ArkUI 对深层对象的观察限制，也避免服务层依赖 UI 框架。
 */
export class AppStore {
  private static instance: AppStore | null = null;

  token: string = '';
  user: User | null = null;
  layers: LayerSet = emptyLayerSet();
  city: string | null = null;
  selectedSport: Sport = Sport.Run;
  unreadNotifications: number = 0;
  active: ActiveWorkout | null = null;
  /** 当前运动层、当前视野的领地缓存。 */
  territories: Territory[] = [];
  territoriesTruncated: boolean = false;
  /** 本次运动本地预期的闭合区域（待确认纹理用）。 */
  pendingPreview: Geometry | null = null;
  /** 地图是否需要回到“本次结算”的范围。 */
  focusGeometry: Geometry | null = null;

  static get(): AppStore {
    if (AppStore.instance === null) {
      AppStore.instance = new AppStore();
    }
    return AppStore.instance;
  }

  setToken(token: string): void {
    this.token = token;
    EventBus.emit(Events.AUTH, token.length > 0 ? 'in' : 'out');
  }

  isLoggedIn(): boolean {
    return this.token.length > 0 && this.user !== null;
  }

  applyMe(me: MeResponse): void {
    this.user = me.user;
    this.layers = me.layers;
    this.city = me.city;
    EventBus.emit(Events.ME, 'me');
    EventBus.emit(Events.LAYERS, 'layers');
  }

  setUser(user: User): void {
    this.user = user;
    EventBus.emit(Events.ME, 'me');
  }

  layer(sport: Sport): LayerSummary {
    return layerOf(this.layers, sport);
  }

  setLayer(summary: LayerSet): void {
    this.layers = summary;
    EventBus.emit(Events.LAYERS, 'layers');
  }

  selectSport(sport: Sport): void {
    if (this.selectedSport !== sport) {
      this.selectedSport = sport;
      this.territories = [];
      this.territoriesTruncated = false;
    }
  }

  setTerritories(list: Territory[], truncated: boolean): void {
    this.territories = list;
    this.territoriesTruncated = truncated;
    EventBus.emit(Events.TERRITORIES, 'territories');
  }

  setActive(active: ActiveWorkout | null): void {
    this.active = active;
    EventBus.emit(Events.WORKOUT, active === null ? 'none' : 'active');
  }

  setUnread(count: number): void {
    this.unreadNotifications = count;
    EventBus.emit(Events.NOTIFICATIONS, 'unread');
  }

  setCity(city: string | null): void {
    this.city = city;
    EventBus.emit(Events.CITY, city === null ? '' : city);
  }

  reset(): void {
    this.token = '';
    this.user = null;
    this.layers = emptyLayerSet();
    this.city = null;
    this.selectedSport = Sport.Run;
    this.unreadNotifications = 0;
    this.active = null;
    this.territories = [];
    this.territoriesTruncated = false;
    this.pendingPreview = null;
    this.focusGeometry = null;
    EventBus.emit(Events.AUTH, 'out');
    EventBus.emit(Events.ME, 'reset');
    EventBus.emit(Events.WORKOUT, 'none');
  }
}
