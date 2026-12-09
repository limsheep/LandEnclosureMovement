/**
 * 定位服务（CONTRACTS 第 6 节）。
 *
 * 只封装系统能力：权限、定位开关、连续定位订阅、定位长时任务。
 * 采点、抽稀、分段、闭合计算是 Tracker 的事，页面不直接调这里。
 * 所有系统调用都包 try/catch：定位失败不能让记录崩溃。
 */

import { abilityAccessCtrl, bundleManager, common, Permissions, wantAgent, WantAgent } from '@kit.AbilityKit';
import { backgroundTaskManager } from '@kit.BackgroundTasksKit';
import { geoLocationManager } from '@kit.LocationKit';
import { Logger } from '../utils/Logger';

const TAG: string = 'LocationService';
const BUNDLE_NAME: string = 'com.landenclosure.app';
const ABILITY_NAME: string = 'EntryAbility';
const CONTINUOUS_TASK_REQUEST_CODE: number = 100;

const PERM_LOCATION: Permissions = 'ohos.permission.LOCATION';
const PERM_APPROXIMATELY_LOCATION: Permissions = 'ohos.permission.APPROXIMATELY_LOCATION';
const PERM_LOCATION_BACKGROUND: Permissions = 'ohos.permission.LOCATION_IN_BACKGROUND';

/** 一次定位结果。字段取自系统 Location，时间统一为毫秒时间戳。 */
export class GeoFix {
  lat: number = 0;
  lng: number = 0;
  altitude: number | null = null;
  accuracy: number = 0;
  speed: number = 0;
  timeMs: number = 0;
}

export class LocationService {
  private static instance: LocationService | null = null;

  /** 应用自己的 accessTokenId，授权检查用；-1 表示还没取到。 */
  private accessTokenId: number = -1;
  private running: boolean = false;
  private listener: ((fix: GeoFix) => void) | null = null;
  private lastFix: GeoFix | null = null;
  private taskRunning: boolean = false;
  /** 长时任务需要 UIAbilityContext；契约里 startContinuousTask 带 context，Tracker 没有，因此绑一次复用。 */
  private hostContext: common.UIAbilityContext | null = null;

  static get(): LocationService {
    if (LocationService.instance === null) {
      LocationService.instance = new LocationService();
    }
    return LocationService.instance;
  }

  /**
   * 记录宿主上下文。由权限申请调用方（MapPage）和 NotificationService.init 各绑一次。
   * 这不是新的跨文件业务能力，只是把系统 API 需要的 Context 留在本服务里。
   */
  bindContext(context: common.UIAbilityContext): void {
    this.hostContext = context;
  }

  boundContext(): common.UIAbilityContext | null {
    return this.hostContext;
  }

  /** 后台定位权限是否已授予。息屏后能不能继续采点，取决于这一条。 */
  async hasBackgroundPermission(): Promise<boolean> {
    return await this.checkPermission(PERM_LOCATION_BACKGROUND);
  }

  /** 是否正在订阅持续定位。 */
  isRunning(): boolean {
    return this.running;
  }

  /** 前台定位权限：精确位置才算拿到（只给模糊位置时精度不够记录轨迹）。 */
  async hasForegroundPermission(): Promise<boolean> {
    const fine = await this.checkPermission(PERM_LOCATION);
    if (fine) {
      return true;
    }
    const coarse = await this.checkPermission(PERM_APPROXIMATELY_LOCATION);
    if (coarse) {
      Logger.warn(TAG, 'only approximately location granted, precise location missing');
    }
    return false;
  }

  /** 申请前台定位。LOCATION 必须与 APPROXIMATELY_LOCATION 一起申请，否则系统会拒绝。 */
  async requestForegroundPermission(context: common.UIAbilityContext): Promise<boolean> {
    const contextValue = context;
    this.bindContext(contextValue);
    try {
      const manager = abilityAccessCtrl.createAtManager();
      const permissions: Permissions[] = [PERM_LOCATION, PERM_APPROXIMATELY_LOCATION];
      const result = await manager.requestPermissionsFromUser(contextValue, permissions);
      const results = result.authResults;
      if (results.length === 0) {
        Logger.warn(TAG, 'foreground permission result empty');
        return false;
      }
      const granted = results[0] === 0;
      Logger.info(TAG, 'foreground permission granted=' + granted);
      return granted;
    } catch (error) {
      Logger.error(TAG, 'requestForegroundPermission failed ' + JSON.stringify(error));
      return false;
    }
  }

  /** 申请后台定位。只在前台权限已授予、用户同意后台说明后调用。 */
  async requestBackgroundPermission(context: common.UIAbilityContext): Promise<boolean> {
    const contextValue = context;
    this.bindContext(contextValue);
    try {
      if (await this.checkPermission(PERM_LOCATION_BACKGROUND)) {
        return true;
      }
      const manager = abilityAccessCtrl.createAtManager();
      const permissions: Permissions[] = [PERM_LOCATION_BACKGROUND];
      const result = await manager.requestPermissionsFromUser(contextValue, permissions);
      const results = result.authResults;
      if (results.length === 0) {
        return false;
      }
      const granted = results[0] === 0;
      Logger.info(TAG, 'background permission granted=' + granted);
      return granted;
    } catch (error) {
      Logger.error(TAG, 'requestBackgroundPermission failed ' + JSON.stringify(error));
      return false;
    }
  }

  /** 系统定位总开关。关闭时不能开始运动（FR-3）。 */
  async isLocationEnabled(): Promise<boolean> {
    try {
      return geoLocationManager.isLocationEnabled();
    } catch (error) {
      Logger.warn(TAG, 'isLocationEnabled failed ' + JSON.stringify(error));
      return false;
    }
  }

  /** 最近一次定位，用于开始前判断信号与地图定位到自己。 */
  async getLastFix(): Promise<GeoFix | null> {
    try {
      // 注意：getLastLocation 是同步接口，不是 Promise。
      const location: geoLocationManager.Location = geoLocationManager.getLastLocation();
      if (location === null || location === undefined) {
        return null;
      }
      const fix = LocationService.toFix(location);
      this.lastFix = fix;
      return fix;
    } catch (error) {
      Logger.warn(TAG, 'getLastLocation failed ' + JSON.stringify(error));
      return null;
    }
  }

  /** 取一次当前定位（默认 6 s 超时），用于地图首次进入 / 点“定位”时把相机移过去。 */
  /** 内存里最近一次定位，不发起新请求。 */
  lastKnownFix(): GeoFix | null {
    return this.lastFix;
  }

  /** 过滤 0,0 和越界坐标，避免地图被移到海上或空白区域。 */
  static isUsableFix(fix: GeoFix | null): boolean {
    if (fix === null) {
      return false;
    }
    if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) {
      return false;
    }
    if (Math.abs(fix.lat) > 90 || Math.abs(fix.lng) > 180) {
      return false;
    }
    return !(fix.lat === 0 && fix.lng === 0);
  }

  /**
   * 优先用新鲜定位：最近一次有效点在允许窗口内就用它，否则拿一次当前定位；
   * 都失败时回退到最近一次。避免地图/运动启动拿到半小时前的旧坐标。
   */
  async getFreshFix(maxAgeMs: number = 10000, timeoutMs: number = 6000): Promise<GeoFix | null> {
    const last = this.lastFix;
    if (last !== null && last.timeMs > 0 && Date.now() - last.timeMs <= maxAgeMs) {
      return last;
    }
    const current = await this.getCurrentFix(timeoutMs);
    return current !== null ? current : last;
  }

  async getCurrentFix(timeoutMs: number = 6000): Promise<GeoFix | null> {
    try {
      const request: geoLocationManager.CurrentLocationRequest = {
        priority: geoLocationManager.LocationRequestPriority.ACCURACY,
        scenario: geoLocationManager.LocationRequestScenario.NAVIGATION,
        maxAccuracy: 100,
        timeoutMs: timeoutMs
      };
      const location = await geoLocationManager.getCurrentLocation(request);
      if (location === null || location === undefined) {
        return null;
      }
      const fix = LocationService.toFix(location);
      this.lastFix = fix;
      return fix;
    } catch (error) {
      Logger.warn(TAG, 'getCurrentLocation failed ' + JSON.stringify(error));
      return null;
    }
  }

  /** 订阅持续定位。interval 1 s，导航场景（持续运动）。重复调用先取消旧订阅。 */
  async start(onFix: (fix: GeoFix) => void): Promise<void> {
    if (this.running) {
      await this.stop();
    }
    this.listener = onFix;
    try {
      // 前台/后台切换后系统可能保留一个已失效的订阅；先清掉再重新注册。
      try {
        geoLocationManager.off('locationChange');
      } catch (error) {
        // 没有旧订阅时 off 会报错，忽略。
      }
      const request: geoLocationManager.ContinuousLocationRequest = {
        interval: 1,
        locationScenario: geoLocationManager.UserActivityScenario.NAVIGATION
      };
      geoLocationManager.on('locationChange', request, (location: geoLocationManager.Location) => {
        this.handleLocation(location);
      });
      this.running = true;
      Logger.info(TAG, 'location subscription started');
    } catch (error) {
      this.running = false;
      Logger.error(TAG, 'locationChange subscribe failed ' + JSON.stringify(error));
    }
  }

  /** 取消订阅。暂停、结束、页面销毁都走这里。 */
  async stop(): Promise<void> {
    try {
      geoLocationManager.off('locationChange');
    } catch (error) {
      Logger.warn(TAG, 'off locationChange failed ' + JSON.stringify(error));
    }
    this.running = false;
    this.listener = null;
  }

  /** 开始定位长时任务（后台继续记录）。失败返回 false，不抛。 */
  async startContinuousTask(context: common.UIAbilityContext): Promise<boolean> {
    const contextValue = context;
    this.bindContext(contextValue);
    if (this.taskRunning) {
      return true;
    }
    try {
      const info: wantAgent.WantAgentInfo = {
        wants: [
          {
            bundleName: BUNDLE_NAME,
            abilityName: ABILITY_NAME,
            parameters: { route: 'workout' }
          }
        ],
        actionType: wantAgent.OperationType.START_ABILITY,
        requestCode: CONTINUOUS_TASK_REQUEST_CODE,
        wantAgentFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG]
      };
      const agent: WantAgent = await wantAgent.getWantAgent(info);
      await backgroundTaskManager.startBackgroundRunning(contextValue,
        backgroundTaskManager.BackgroundMode.LOCATION, agent);
      this.taskRunning = true;
      Logger.info(TAG, 'background running started');
      return true;
    } catch (error) {
      this.taskRunning = false;
      Logger.warn(TAG, 'startBackgroundRunning failed ' + JSON.stringify(error));
      return false;
    }
  }

  /** 停止定位长时任务。没有启动过、或上下文丢失时直接返回。 */
  async stopContinuousTask(): Promise<void> {
    if (!this.taskRunning) {
      return;
    }
    const contextValue = this.hostContext;
    this.taskRunning = false;
    if (contextValue === null) {
      Logger.warn(TAG, 'stopContinuousTask without context');
      return;
    }
    try {
      await backgroundTaskManager.stopBackgroundRunning(contextValue);
      Logger.info(TAG, 'background running stopped');
    } catch (error) {
      Logger.warn(TAG, 'stopBackgroundRunning failed ' + JSON.stringify(error));
    }
  }

  private handleLocation(location: geoLocationManager.Location): void {
    if (location === null || location === undefined) {
      return;
    }
    const fix = LocationService.toFix(location);
    // 忽略乱序到达的旧缓存点，避免定位/轨迹被拉回旧位置。
    if (this.lastFix !== null && fix.timeMs > 0 && this.lastFix.timeMs > fix.timeMs) {
      return;
    }
    this.lastFix = fix;
    const callback = this.listener;
    if (callback !== null) {
      callback(fix);
    }
  }

  private static toFix(location: geoLocationManager.Location): GeoFix {
    const fix = new GeoFix();
    fix.lat = location.latitude;
    fix.lng = location.longitude;
    const altitude: number | undefined = location.altitude;
    fix.altitude = altitude === undefined ? null : altitude;
    const accuracy: number | undefined = location.accuracy;
    fix.accuracy = accuracy === undefined ? 0 : accuracy;
    const speed: number | undefined = location.speed;
    fix.speed = speed === undefined || speed < 0 ? 0 : speed;
    // Location 的时间字段是 timeStamp（毫秒），不是 time。
    const timeStamp: number | undefined = location.timeStamp;
    fix.timeMs = timeStamp === undefined || timeStamp <= 0 ? Date.now() : timeStamp;
    return fix;
  }

  private async checkPermission(permission: Permissions): Promise<boolean> {
    try {
      const tokenId = await this.resolveAccessTokenId();
      if (tokenId < 0) {
        return false;
      }
      const manager = abilityAccessCtrl.createAtManager();
      const status = await manager.checkAccessToken(tokenId, permission);
      return status === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED;
    } catch (error) {
      Logger.warn(TAG, 'checkAccessToken failed ' + JSON.stringify(error));
      return false;
    }
  }

  private async resolveAccessTokenId(): Promise<number> {
    if (this.accessTokenId >= 0) {
      return this.accessTokenId;
    }
    try {
      const info = await bundleManager.getBundleInfoForSelf(
        bundleManager.BundleFlag.GET_BUNDLE_INFO_WITH_APPLICATION);
      this.accessTokenId = info.appInfo.accessTokenId;
    } catch (error) {
      Logger.error(TAG, 'getBundleInfoForSelf failed ' + JSON.stringify(error));
      this.accessTokenId = -1;
    }
    return this.accessTokenId;
  }
}
