/**
 * 轨迹记录器（CONTRACTS 第 7 节，PRD 7.2 / 7.3）。
 *
 * 一次运动 = 一个 LocalSession + 一组 TrackPoint。所有采集规则都在这里：
 * 精度过滤、4 m 抽稀、45 s / 80 m 分段、自动暂停、批量落盘、断点上传、
 * 闭合候选提示、结束时打包成待结算记录。
 *
 * 依赖方向：Tracker → LocationService / NotificationService / SettlementService / LocalDb / ApiClient。
 * SettlementService 不反向依赖 Tracker，避免成环。
 */

import { ClosureDetector, ClosureHint } from '../common/Closure';
import { Copy } from '../common/Copy';
import { Geo } from '../common/Geo';
import { TrackPolicy } from '../common/SportConfig';
import { Geometry, Sport, TerritoryResult, TrackPoint } from '../common/Types';
import { Events, EventBus } from '../utils/EventBus';
import { Logger, AppError } from '../utils/Logger';
import { ApiClient } from './ApiClient';
import { ActiveWorkout, AppStore } from './AppStore';
import { Haptics } from './Haptics';
import { GeoFix, LocationService } from './LocationService';
import { LocalDb } from './LocalDb';
import { LocalSession, SessionCodec } from './LocalSession';
import { NotificationService } from './NotificationService';
import { SettlementService } from './SettlementService';

const TAG: string = 'Tracker';

const STATUS_IDLE: string = 'idle';
const STATUS_RECORDING: string = 'recording';
const STATUS_PAUSED: string = 'paused';

/** 通知栏更新间隔：不要每秒发通知。 */
const NOTIFY_INTERVAL_MS: number = 5000;
/** 落盘间隔。 */
const PERSIST_INTERVAL_MS: number = TrackPolicy.UPLOAD_BATCH_MS;
/** 单点最大速度（m/s），用于钳制跳点造成的假速度。 */
const MAX_POINT_SPEED_MS: number = 40;

export class Tracker {
  private static instance: Tracker | null = null;

  private session: LocalSession | null = null;
  private points: TrackPoint[] = [];
  private detector: ClosureDetector | null = null;
  private status: string = STATUS_IDLE;

  private fixCount: number = 0;
  private droppedFixCount: number = 0;
  private segment: number = 0;
  private pausedAtMs: number = 0;
  private pausedTotalMs: number = 0;
  private lastFix: GeoFix | null = null;
  private distanceM: number = 0;
  private movingDurationMs: number = 0;

  private lastSavedSeq: number = 0;
  private lastSaveMs: number = 0;
  private uploadedSeq: number = 0;
  private lastUploadMs: number = 0;
  private lastNotifyMs: number = 0;

  private canClose: boolean = false;
  private previewAreaM2: number = 0;
  private needCloserM: number = 0;
  private closeButSmall: boolean = false;
  private signalWeak: boolean = false;
  private wasClose: boolean = false;
  private autoPaused: boolean = false;
  private stationarySinceMs: number = 0;

  private allowBackground: boolean = false;
  private backgroundTaskRunning: boolean = false;
  /** 后台长时任务没跑起来：息屏后系统可能挂起进程，轨迹会断。 */
  private backgroundLimited: boolean = false;
  private subscribed: boolean = false;
  private saving: boolean = false;
  private uploading: boolean = false;
  private starting: boolean = false;
  private tickTimer: number = -1;

  static get(): Tracker {
    if (Tracker.instance === null) {
      Tracker.instance = new Tracker();
    }
    return Tracker.instance;
  }

  isActive(): boolean {
    return this.session !== null && this.status !== STATUS_IDLE;
  }

  /** 开始一场运动。同一账号同时只允许一场，已有进行中的直接返回。 */
  async start(sport: Sport, allowBackground: boolean): Promise<void> {
    const store = AppStore.get();
    if (store.active !== null) {
      throw new AppError('SESSION_ACTIVE', '还有一次运动没有结束');
    }
    if (this.starting) {
      throw new AppError('STARTING', '正在开始，请稍候');
    }
    if (this.session !== null) {
      // 运行时残留但没有可恢复的 active：清掉，避免静默拒绝开始。
      Logger.warn(TAG, 'stale tracker session without active store, clearing');
      this.clearRuntime();
    }
    this.starting = true;
    try {
      await this.startInternal(sport, allowBackground);
    } finally {
      this.starting = false;
    }
  }

  private async startInternal(sport: Sport, allowBackground: boolean): Promise<void> {
    const store = AppStore.get();
    const user = store.user;
    if (user === null) {
      Logger.warn(TAG, 'start ignored: not logged in');
      return;
    }

    // 本机可能还留着上一场没结束的记录（进程被杀后没恢复）。先接上，不新开一场。
    let unfinished: LocalSession | null = null;
    try {
      unfinished = await LocalDb.get().getActiveSession(user.id);
    } catch (error) {
      Logger.warn(TAG, 'getActiveSession before start failed ' + JSON.stringify(error));
    }
    if (unfinished !== null) {
      Logger.warn(TAG, 'unfinished session found, restore instead of start');
      await this.restoreIfNeeded();
      if (this.session !== null) {
        return;
      }
    }

    this.resetRuntime();
    const session = new LocalSession();
    session.id = Tracker.newSessionId();
    session.userId = user.id;
    session.sport = sport;
    session.startedAtMs = Date.now();
    session.status = 'active';
    session.result = TerritoryResult.Pending;
    session.pendingSync = true;
    session.finishPending = false;
    session.pointsJson = '[]';
    session.uploadedSeq = 0;
    session.updatedAtMs = session.startedAtMs;

    this.session = session;
    this.detector = new ClosureDetector(sport);
    this.status = STATUS_RECORDING;
    this.allowBackground = allowBackground;
    this.backgroundLimited = false;
    store.pendingPreview = null;
    this.publish();

    // 先落一行本机记录：即使随后进程被杀，这次运动也还在。
    await this.persist();

    // 服务端会话放后台：没网时 createSession 要等满 15 s 超时，不能拖住「开始」。
    // 结算时 SettlementService 还会再补建一次，这里失败不影响记录。
    this.runQuiet(this.createServerSession(session.id, sport), 'createSession');

    await this.subscribeLocation();
    // 首点不用等下一次 locationChange：先抓一次当前定位，地图/轨迹立刻有位置。
    this.runQuiet(this.catchUpFix(4000), 'initial fix');
    if (allowBackground) {
      this.runQuiet(this.startBackgroundTask(), 'startContinuousTask');
    }
    this.startTimer();
    this.publish();
    this.notifyIfDue(true);
  }

  /** 暂停：停止采集，时长不再累加。auto 为自动暂停（跑步/步行静止 90 s）。 */
  async pause(auto: boolean): Promise<void> {
    const session = this.session;
    if (session === null || this.status === STATUS_PAUSED) {
      return;
    }
    this.status = STATUS_PAUSED;
    this.pausedAtMs = Date.now();
    this.autoPaused = auto;
    this.stationarySinceMs = 0;
    this.wasClose = false;
    this.stopTimer();
    try {
      await LocationService.get().stop();
    } catch (error) {
      Logger.warn(TAG, 'stop location on pause failed ' + JSON.stringify(error));
    }
    this.subscribed = false;
    this.publish();
    await this.persist();
    if (auto) {
      Haptics.autoPause();
    }
    this.notifyIfDue(true);
    Logger.info(TAG, 'paused auto=' + auto);
  }

  /** 继续：累计暂停时长，重启定位，新点落在新段，避免把暂停缺口连成边。 */
  async resume(): Promise<void> {
    const session = this.session;
    if (session === null || this.status === STATUS_RECORDING) {
      return;
    }
    const now = Date.now();
    if (this.pausedAtMs > 0) {
      this.pausedTotalMs += Math.max(0, now - this.pausedAtMs);
    }
    this.pausedAtMs = 0;
    this.status = STATUS_RECORDING;
    this.autoPaused = false;
    this.stationarySinceMs = 0;
    this.wasClose = false;
    this.segment += 1;
    await this.subscribeLocation();
    this.startTimer();
    this.publish();
    await this.persist();
    this.notifyIfDue(true);
    Logger.info(TAG, 'resumed');
  }

  /**
   * 结束：落盘为 finished + finishPending，清界面状态，然后异步交给结算。
   * 返回 local session id（已落盘）。
   */
  async finish(): Promise<string> {
    const session = this.session;
    if (session === null) {
      return '';
    }
    const localId = session.id;
    this.stopTimer();
    try {
      await LocationService.get().stop();
    } catch (error) {
      Logger.warn(TAG, 'stop location on finish failed ' + JSON.stringify(error));
    }
    this.subscribed = false;
    if (this.backgroundTaskRunning) {
      try {
        await LocationService.get().stopContinuousTask();
      } catch (error) {
        Logger.warn(TAG, 'stop continuous task failed ' + JSON.stringify(error));
      }
      this.backgroundTaskRunning = false;
    }

    const now = Date.now();
    session.distanceM = this.distanceM;
    session.durationS = this.computeDurationS(now);
    session.movingDurationS = Math.round(this.movingDurationMs / 1000);
    session.endedAtMs = now;
    session.status = 'finished';
    session.result = TerritoryResult.Pending;
    session.reason = '';
    session.pendingSync = true;
    session.finishPending = true;
    session.uploadedSeq = this.uploadedSeq;
    session.pointsJson = SessionCodec.encodePoints(this.points);
    session.updatedAtMs = now;

    try {
      await LocalDb.get().saveSession(session);
    } catch (error) {
      Logger.error(TAG, 'save finished session failed ' + JSON.stringify(error));
    }

    this.clearRuntime();
    AppStore.get().setActive(null);
    AppStore.get().pendingPreview = null;
    this.runQuiet(NotificationService.get().hideRecording(), 'hideRecording');
    EventBus.emit(Events.SESSIONS, localId);

    // 结算不阻塞页面：结算页观察 Events.SESSIONS，再用 localId 读本机记录。
    this.runQuiet(SettlementService.get().submit(localId), 'submit settlement');
    Logger.info(TAG, 'finished ' + localId + ' distance=' + session.distanceM);
    return localId;
  }

  /** 进程被系统回收后恢复进行中的那场。没有就什么都不做，绝不新开一场。 */
  async restoreIfNeeded(): Promise<void> {
    if (this.session !== null) {
      return;
    }
    const store = AppStore.get();
    const user = store.user;
    if (user === null) {
      return;
    }
    let loaded: LocalSession | null = null;
    try {
      loaded = await LocalDb.get().getActiveSession(user.id);
    } catch (error) {
      Logger.error(TAG, 'getActiveSession failed ' + JSON.stringify(error));
      return;
    }
    if (loaded === null || loaded.status !== 'active') {
      return;
    }
    const session = loaded;
    const points = SessionCodec.decodePoints(session.pointsJson);

    this.resetRuntime();
    this.session = session;
    this.points = points;
    this.segment = points.length > 0 ? points[points.length - 1].segment : 0;
    this.uploadedSeq = Math.max(0, Math.min(session.uploadedSeq, points.length));
    this.lastSavedSeq = points.length;
    this.status = STATUS_RECORDING;
    this.detector = new ClosureDetector(session.sport);
    try {
      this.detector.load(points);
    } catch (error) {
      Logger.warn(TAG, 'detector.load failed ' + JSON.stringify(error));
    }
    this.recomputeFromPoints();
    this.updateClosure(false);
    this.publish();

    await this.subscribeLocation();
    this.runQuiet(this.catchUpFix(4000), 'restore fix');
    this.runQuiet(this.startBackgroundTask(), 'restoreContinuousTask');
    this.startTimer();
    this.notifyIfDue(true);
    EventBus.emit(Events.WORKOUT, 'restored');
    EventBus.emit(Events.TOAST, Copy.processRestored(session.sport));
    Logger.info(TAG, 'restored ' + session.id + ' with ' + points.length + ' points');
  }

  /** 回到前台：定位订阅被系统断掉时重新接上，刷新通知与界面。 */
  onAppForeground(): void {
    const session = this.session;
    if (session === null) {
      return;
    }
    if (this.status === STATUS_RECORDING) {
      // 不论 subscribed 标记如何，都重新注册一次，避免系统回收后回调已失效。
      this.runQuiet(this.resyncAfterForeground(), 'foreground resync');
    }
    this.publish();
    this.notifyIfDue(true);
  }

  /** 后台：把内存里的点和已上传进度落一次盘，降低被系统回收时的丢失量。 */
  onAppBackground(): void {
    if (this.session === null) {
      return;
    }
    this.runQuiet(this.persist(), 'persist background');
    this.maybeUpload();
  }

  private async resyncAfterForeground(): Promise<void> {
    await this.subscribeLocation();
    await this.catchUpFix(4000);
    this.publish();
  }

  /** 主动抓一次当前定位并喂给 handleFix；用于启动/恢复/回前台补点。 */
  private async catchUpFix(timeoutMs: number): Promise<void> {
    if (this.session === null || this.status !== STATUS_RECORDING) {
      return;
    }
    const fix = await LocationService.get().getCurrentFix(timeoutMs);
    if (fix !== null) {
      this.handleFix(fix);
    }
  }

  /** 当前界面快照。没有进行中的运动时返回空快照。 */
  snapshot(): ActiveWorkout {
    return this.buildActive();
  }

  /** 当前点列的只读副本，供运动页增量画线，避免每 3 s 读一次本地数据库。 */
  currentPoints(): TrackPoint[] {
    return this.points.slice();
  }

  /** 仅调试用：丢掉当前这场，不结算。 */
  async discard(): Promise<void> {
    const session = this.session;
    this.stopTimer();
    try {
      await LocationService.get().stop();
    } catch (error) {
      Logger.warn(TAG, 'discard stop location failed ' + JSON.stringify(error));
    }
    if (this.backgroundTaskRunning) {
      try {
        await LocationService.get().stopContinuousTask();
      } catch (error) {
        Logger.warn(TAG, 'discard stop continuous task failed ' + JSON.stringify(error));
      }
    }
    this.clearRuntime();
    AppStore.get().setActive(null);
    AppStore.get().pendingPreview = null;
    this.runQuiet(NotificationService.get().hideRecording(), 'hideRecording');
    if (session !== null) {
      try {
        await LocalDb.get().deleteSession(session.id);
      } catch (error) {
        Logger.warn(TAG, 'discard deleteSession failed ' + JSON.stringify(error));
      }
    }
  }

  // ---------------------------------------------------------------- 采点

  private handleFix = (fix: GeoFix): void => {
    const session = this.session;
    if (session === null || this.status !== STATUS_RECORDING) {
      return;
    }
    if (!LocationService.isUsableFix(fix)) {
      return;
    }
    // 精度差于 40 m：丢弃，但把“信号弱”如实报到界面上。
    if (fix.accuracy > TrackPolicy.MAX_ACCURACY_M) {
      this.signalWeak = true;
      this.droppedFixCount += 1;
      this.publish();
      return;
    }
    this.signalWeak = false;
    this.fixCount += 1;

    const last = this.points.length > 0 ? this.points[this.points.length - 1] : null;
    let now = fix.timeMs > 0 ? fix.timeMs : Date.now();
    if (last !== null && now <= last.ts) {
      now = last.ts + 1;
    }
    this.lastFix = fix;

    // 静止判定：速度低于 0.5 km/h 且持续 90 s，跑步和步行自动暂停。
    // 这里用墙钟时间，因为计时器（tick）也是拿 Date.now() 比较。
    const speedMs = this.effectiveSpeedOf(fix, now);
    if (speedMs >= TrackPolicy.MOVING_SPEED_MS) {
      this.stationarySinceMs = 0;
    } else if (this.stationarySinceMs === 0) {
      this.stationarySinceMs = Date.now();
    }

    if (this.points.length >= TrackPolicy.MAX_POINTS) {
      Logger.warn(TAG, 'point limit ' + TrackPolicy.MAX_POINTS + ' reached, drop fix');
      this.publish();
      return;
    }

    let newSegment = false;
    if (last !== null) {
      const gapM = Geo.distance(last.lat, last.lng, fix.lat, fix.lng);
      const gapMs = now - last.ts;
      if (gapMs > TrackPolicy.GAP_TIME_MS || gapM > TrackPolicy.GAP_DISTANCE_M) {
        // 跳点、丢星、暂停：段号 +1，段与段之间不连线。
        this.segment += 1;
        newSegment = true;
      } else if (gapM < TrackPolicy.THINNING_M) {
        // 过密点：不新增顶点，不计距离，只刷新界面。
        this.publish();
        return;
      }
    }

    const point = new TrackPoint();
    point.seq = this.points.length;
    point.lat = fix.lat;
    point.lng = fix.lng;
    point.altitude = fix.altitude;
    point.accuracy = Math.round(fix.accuracy * 10) / 10;
    point.speed = newSegment ? 0 : Math.min(speedMs, MAX_POINT_SPEED_MS);
    point.ts = now;
    point.segment = this.segment;

    if (last !== null && !newSegment) {
      this.distanceM += Geo.distance(last.lat, last.lng, point.lat, point.lng);
      if (speedMs >= TrackPolicy.MOVING_SPEED_MS) {
        const dtMs = Math.min(Math.max(0, now - last.ts), TrackPolicy.GAP_TIME_MS);
        this.movingDurationMs += dtMs;
      }
    }

    this.points.push(point);
    if (this.detector !== null) {
      try {
        this.detector.add(point);
      } catch (error) {
        Logger.warn(TAG, 'detector.add failed ' + JSON.stringify(error));
      }
    }
    this.updateClosure(true);
    this.publish();
    this.schedulePersist();
  };

  // ------------------------------------------------------- 闭合候选

  private updateClosure(feedback: boolean): void {
    const detector = this.detector;
    if (detector === null) {
      return;
    }
    let hint = new ClosureHint();
    try {
      hint = detector.evaluate();
    } catch (error) {
      Logger.warn(TAG, 'detector.evaluate failed ' + JSON.stringify(error));
      return;
    }
    this.canClose = hint.candidate !== null && hint.candidate.eligible;
    this.previewAreaM2 = hint.previewAreaM2;
    this.needCloserM = hint.needCloserM;
    this.closeButSmall = hint.withinThreshold && !this.canClose;
    if (feedback && hint.withinThreshold && !this.wasClose) {
      Haptics.closeReady();
    }
    this.wasClose = hint.withinThreshold;
    if (this.canClose) {
      this.updatePreviewGeometry(hint);
    }
  }

  /** 本地预期的闭合区域，结算页 / 地图用待确认纹理画出来。 */
  private updatePreviewGeometry(hint: ClosureHint): void {
    if (hint.candidate === null) {
      return;
    }
    const ring = hint.candidate.ring;
    if (ring.length < 3) {
      return;
    }
    const closed: number[][] = [];
    for (const pair of ring) {
      closed.push([pair[0], pair[1]]);
    }
    const first = ring[0];
    const tail = ring[ring.length - 1];
    if (first[0] !== tail[0] || first[1] !== tail[1]) {
      closed.push([first[0], first[1]]);
    }
    const polygon: number[][][] = [closed];
    const coordinates: number[][][][] = [polygon];
    const geometry = new Geometry();
    geometry.type = 'MultiPolygon';
    geometry.coordinates = coordinates;
    AppStore.get().pendingPreview = geometry;
  }

  // ------------------------------------------------------- 落盘与上传

  private schedulePersist(): void {
    const now = Date.now();
    const dueByCount = this.points.length - this.lastSavedSeq >= TrackPolicy.UPLOAD_BATCH_POINTS;
    const dueByTime = this.points.length > this.lastSavedSeq && now - this.lastSaveMs >= PERSIST_INTERVAL_MS;
    if (dueByCount || dueByTime) {
      this.runQuiet(this.persist(), 'persist');
    }
    this.maybeUpload();
  }

  /** 写本机。失败只记日志，下一个批次会再写。 */
  private async persist(): Promise<void> {
    const session = this.session;
    if (session === null || this.saving) {
      return;
    }
    this.saving = true;
    try {
      session.distanceM = this.distanceM;
      session.durationS = this.computeDurationS(Date.now());
      session.movingDurationS = Math.round(this.movingDurationMs / 1000);
      session.uploadedSeq = this.uploadedSeq;
      session.pointsJson = SessionCodec.encodePoints(this.points);
      session.updatedAtMs = Date.now();
      await LocalDb.get().saveSession(session);
      this.lastSavedSeq = this.points.length;
      this.lastSaveMs = Date.now();
    } catch (error) {
      Logger.warn(TAG, 'persist failed ' + JSON.stringify(error));
    } finally {
      this.saving = false;
    }
  }

  private maybeUpload(): void {
    const session = this.session;
    if (session === null || session.serverId.length === 0) {
      return;
    }
    if (this.uploading) {
      return;
    }
    const pending = this.points.length - this.uploadedSeq;
    if (pending <= 0) {
      return;
    }
    const now = Date.now();
    const dueByCount = pending >= TrackPolicy.UPLOAD_BATCH_POINTS;
    const dueByTime = now - this.lastUploadMs >= TrackPolicy.UPLOAD_BATCH_MS;
    if (!dueByCount && !dueByTime) {
      return;
    }
    this.lastUploadMs = now;
    this.runQuiet(this.uploadPending(), 'appendPoints');
  }

  /** 按 uploadedSeq 断点补传，失败就留着交给 SyncService。 */
  private async uploadPending(): Promise<void> {
    const session = this.session;
    if (session === null || this.uploading) {
      return;
    }
    this.uploading = true;
    try {
      while (this.uploadedSeq < this.points.length) {
        const current = this.session;
        if (current === null || current.id !== session.id || current.serverId.length === 0) {
          break;
        }
        const start = this.uploadedSeq;
        const end = Math.min(start + TrackPolicy.UPLOAD_BATCH_POINTS, this.points.length);
        const batch = this.points.slice(start, end);
        if (batch.length === 0) {
          break;
        }
        const nextSeq = await ApiClient.get().appendPoints(current.serverId, start, batch);
        this.uploadedSeq = nextSeq > start ? Math.min(nextSeq, this.points.length) : end;
        current.uploadedSeq = this.uploadedSeq;
      }
      if (this.uploadedSeq > 0) {
        await this.persist();
      }
    } catch (error) {
      Logger.warn(TAG, 'upload failed, keep queue: ' + JSON.stringify(error));
    } finally {
      this.uploading = false;
    }
  }

  // ------------------------------------------------------- 计时与通知

  private startTimer(): void {
    this.stopTimer();
    this.tickTimer = setInterval(this.tick, 1000);
  }

  private stopTimer(): void {
    if (this.tickTimer >= 0) {
      clearInterval(this.tickTimer);
      this.tickTimer = -1;
    }
  }

  private tick = (): void => {
    const session = this.session;
    if (session === null) {
      this.stopTimer();
      return;
    }
    const now = Date.now();
    if (this.status === STATUS_RECORDING) {
      if (this.computeDurationS(now) >= TrackPolicy.MAX_DURATION_S) {
        Logger.warn(TAG, 'max duration reached, auto pause');
        this.runQuiet(this.pause(true), 'pause at max duration');
        return;
      }
      if (this.shouldAutoPause(now)) {
        Logger.info(TAG, 'auto pause after stationary');
        this.runQuiet(this.pause(true), 'auto pause');
        return;
      }
    }
    this.publish();
    this.notifyIfDue(false);
  };

  private shouldAutoPause(now: number): boolean {
    const session = this.session;
    if (session === null || this.status !== STATUS_RECORDING) {
      return false;
    }
    if (session.sport === Sport.Ride) {
      return false;
    }
    if (this.stationarySinceMs <= 0) {
      return false;
    }
    return now - this.stationarySinceMs >= TrackPolicy.AUTO_PAUSE_MS;
  }

  private notifyIfDue(force: boolean): void {
    const session = this.session;
    if (session === null) {
      return;
    }
    const now = Date.now();
    if (!force && now - this.lastNotifyMs < NOTIFY_INTERVAL_MS) {
      return;
    }
    this.lastNotifyMs = now;
    const paused = this.status === STATUS_PAUSED;
    this.runQuiet(NotificationService.get().showRecording(session.sport,
      this.computeDurationS(now), this.distanceM, paused), 'showRecording');
  }

  // ------------------------------------------------------- 其它

  private async subscribeLocation(): Promise<void> {
    try {
      await LocationService.get().start(this.handleFix);
      this.subscribed = LocationService.get().isRunning();
    } catch (error) {
      this.subscribed = false;
      Logger.error(TAG, 'location subscribe failed ' + JSON.stringify(error));
    }
  }

  /**
   * 建服务端会话（后台跑）。拿到 id 时这场可能已经结束或换了场，按 id 校验后只认当前这场。
   * 断网时这里会失败，记录照旧在本机，结算时 SettlementService 再补建。
   */
  private async createServerSession(localId: string, sport: Sport): Promise<void> {
    let serverId = '';
    try {
      const summary = await ApiClient.get().createSession(sport);
      if (summary !== null && summary.id.length > 0) {
        serverId = summary.id;
      }
    } catch (error) {
      Logger.warn(TAG, 'createSession failed, continue offline: ' + JSON.stringify(error));
      return;
    }
    const current = this.session;
    if (serverId.length === 0 || current === null || current.id !== localId ||
      current.serverId.length > 0) {
      return;
    }
    current.serverId = serverId;
    current.updatedAtMs = Date.now();
    await this.persist();
    Logger.info(TAG, 'server session ' + serverId + ' for ' + localId);
    // 断网期间攒下的点，拿到会话后立刻补传，别等到结算。
    this.maybeUpload();
  }

  private async startBackgroundTask(): Promise<void> {
    const location = LocationService.get();
    const context = location.boundContext();
    if (context === null) {
      Logger.warn(TAG, 'no host context, continuous task skipped');
      this.markBackgroundLimited(true);
      return;
    }
    // 息屏断点的根因通常是缺后台定位权限：用户之前拒过一次，长时任务起不来。
    // 这里每次开局都补一次检查，缺就当场申请（系统弹窗），避免静默降级。
    if (!(await location.hasBackgroundPermission())) {
      Logger.warn(TAG, 'background permission missing, requesting');
      await location.requestBackgroundPermission(context);
      AppStorage.setOrCreate<boolean>('bg.permissionGranted',
        await location.hasBackgroundPermission());
      AppStorage.setOrCreate<boolean>('bg.permissionAsked', true);
    }
    const started = await location.startContinuousTask(context);
    this.backgroundTaskRunning = started;
    this.markBackgroundLimited(!started);
    if (!started) {
      Logger.warn(TAG, 'continuous task refused, background recording limited');
    }
  }

  /** 后台长时任务是否处于受限状态（息屏可能断点）。 */
  isBackgroundLimited(): boolean {
    return this.backgroundLimited;
  }

  /** 前后台切换时补一次长时任务；已经有任务在跑则直接返回。 */
  ensureContinuousTask(): void {
    if (this.session === null || this.status === STATUS_IDLE) {
      return;
    }
    if (this.backgroundTaskRunning) {
      return;
    }
    this.runQuiet(this.startBackgroundTask(), 'ensureContinuousTask');
  }

  private markBackgroundLimited(limited: boolean): void {
    if (this.backgroundLimited === limited) {
      return;
    }
    this.backgroundLimited = limited;
    this.publish();
  }

  private computeDurationS(now: number): number {
    const session = this.session;
    if (session === null) {
      return 0;
    }
    let endMs = now;
    if (this.status === STATUS_PAUSED && this.pausedAtMs > 0) {
      endMs = this.pausedAtMs;
    }
    let elapsedMs = endMs - session.startedAtMs - this.pausedTotalMs;
    if (elapsedMs < 0) {
      elapsedMs = 0;
    }
    const seconds = Math.floor(elapsedMs / 1000);
    return Math.min(seconds, TrackPolicy.MAX_DURATION_S);
  }

  private effectiveSpeedOf(fix: GeoFix, now: number): number {
    if (fix.speed > 0) {
      return fix.speed;
    }
    const last = this.points.length > 0 ? this.points[this.points.length - 1] : null;
    if (last === null) {
      return 0;
    }
    const dtS = (now - last.ts) / 1000;
    if (dtS <= 0) {
      return 0;
    }
    return Geo.distance(last.lat, last.lng, fix.lat, fix.lng) / dtS;
  }

  /** 恢复时按点列重算距离与移动时长（暂停时长没有落盘字段，只能按墙钟算）。 */
  private recomputeFromPoints(): void {
    let distance = 0;
    let movingMs = 0;
    let last: TrackPoint | null = null;
    for (const point of this.points) {
      if (last !== null && last.segment === point.segment) {
        distance += Geo.distance(last.lat, last.lng, point.lat, point.lng);
        if (point.speed >= TrackPolicy.MOVING_SPEED_MS) {
          const dtMs = Math.min(Math.max(0, point.ts - last.ts), TrackPolicy.GAP_TIME_MS);
          movingMs += dtMs;
        }
      }
      last = point;
    }
    this.distanceM = distance;
    this.movingDurationMs = movingMs;
    if (this.points.length > 0) {
      const tail = this.points[this.points.length - 1];
      const fix = new GeoFix();
      fix.lat = tail.lat;
      fix.lng = tail.lng;
      fix.altitude = tail.altitude;
      fix.accuracy = tail.accuracy;
      fix.speed = tail.speed;
      fix.timeMs = tail.ts;
      this.lastFix = fix;
    }
  }

  private buildActive(): ActiveWorkout {
    const active = new ActiveWorkout();
    const session = this.session;
    if (session === null) {
      return active;
    }
    const fix = this.lastFix;
    active.sessionId = session.id;
    active.sport = session.sport;
    active.startedAtMs = session.startedAtMs;
    active.status = this.status === STATUS_PAUSED ? 'paused' : 'recording';
    active.distanceM = this.distanceM;
    active.durationS = this.computeDurationS(Date.now());
    active.movingDurationS = Math.round(this.movingDurationMs / 1000);
    active.pointCount = this.points.length;
    active.previewAreaM2 = this.previewAreaM2;
    active.canClose = this.canClose;
    active.needCloserM = this.needCloserM;
    active.signalWeak = this.signalWeak;
    active.autoPaused = this.autoPaused;
    active.hasFix = fix !== null;
    active.lastLat = fix === null ? 0 : fix.lat;
    active.lastLng = fix === null ? 0 : fix.lng;
    active.closeButSmall = this.closeButSmall;
    return active;
  }

  private publish(): void {
    if (this.session === null) {
      AppStore.get().setActive(null);
      return;
    }
    AppStore.get().setActive(this.buildActive());
  }

  /** 开始/恢复前清运行时状态（不动 session 本身的持久化字段）。 */
  private resetRuntime(): void {
    this.stopTimer();
    this.points = [];
    this.detector = null;
    this.status = STATUS_IDLE;
    this.fixCount = 0;
    this.droppedFixCount = 0;
    this.segment = 0;
    this.pausedAtMs = 0;
    this.pausedTotalMs = 0;
    this.lastFix = null;
    this.distanceM = 0;
    this.movingDurationMs = 0;
    this.lastSavedSeq = 0;
    this.lastSaveMs = 0;
    this.uploadedSeq = 0;
    this.lastUploadMs = 0;
    this.lastNotifyMs = 0;
    this.canClose = false;
    this.previewAreaM2 = 0;
    this.needCloserM = 0;
    this.closeButSmall = false;
    this.signalWeak = false;
    this.wasClose = false;
    this.autoPaused = false;
    this.stationarySinceMs = 0;
    this.allowBackground = false;
    this.backgroundTaskRunning = false;
    this.subscribed = false;
    this.saving = false;
    this.uploading = false;
  }

  /** 结束/丢弃后彻底清空，包括 session 引用。 */
  private clearRuntime(): void {
    this.resetRuntime();
    this.session = null;
  }

  /** 内部 async 调用统一挂这句，保证没有未处理的 Promise 拒绝。 */
  private runQuiet(promise: Promise<void>, tag: string): void {
    promise.catch((error: Error) => {
      Logger.warn(TAG, tag + ' failed ' + JSON.stringify(error));
    });
  }

  private static newSessionId(): string {
    const random = Math.floor(Math.random() * 1679616).toString(36);
    return 'L' + Date.now().toString(36) + '-' + random;
  }
}
