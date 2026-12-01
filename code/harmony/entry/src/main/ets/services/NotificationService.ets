/**
 * 通知服务（CONTRACTS 第 10 节）。
 *
 * 两类通知：
 * 1. 录制常驻通知，固定 id，ongoing，点按回到运动中页面（route=workout）。
 * 2. 领地被覆盖的普通通知，id 由业务 id 哈希，点按进通知列表（route=notifications）。
 * 通知权限被关掉时应用内账本仍然完整，这里只静默失败。
 */

import { common, wantAgent, WantAgent } from '@kit.AbilityKit';
import { notificationManager } from '@kit.NotificationKit';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { NotificationItem, Sport } from '../common/Types';
import { ApiClient } from './ApiClient';
import { AppStore } from './AppStore';
import { LocationService } from './LocationService';
import { Logger } from '../utils/Logger';

const TAG: string = 'NotificationService';
const BUNDLE_NAME: string = 'com.landenclosure.app';
const ABILITY_NAME: string = 'EntryAbility';

/** 录制常驻通知 id（固定）。 */
const RECORDING_NOTIFICATION_ID: number = 1001;
/** 领地变化通知的 id 区间起点。 */
const TERRITORY_NOTIFICATION_BASE: number = 2000;
const TERRITORY_NOTIFICATION_RANGE: number = 100000;

export class NotificationService {
  private static instance: NotificationService | null = null;

  private context: common.UIAbilityContext | null = null;
  private enabled: boolean = false;

  static get(): NotificationService {
    if (NotificationService.instance === null) {
      NotificationService.instance = new NotificationService();
    }
    return NotificationService.instance;
  }

  /** 保存上下文。同时把 Context 交给定位服务，供后台定位长时任务复用。 */
  async init(context: common.UIAbilityContext): Promise<void> {
    this.context = context;
    LocationService.get().bindContext(context);
    Logger.info(TAG, 'init');
  }

  /** 申请通知权限。已开启返回 true；用户拒绝返回 false。 */
  async requestEnable(): Promise<boolean> {
    const contextValue = this.context;
    if (contextValue === null) {
      return false;
    }
    try {
      if (await notificationManager.isNotificationEnabled()) {
        this.enabled = true;
        return true;
      }
      await notificationManager.requestEnableNotification(contextValue);
      this.enabled = await notificationManager.isNotificationEnabled();
      Logger.info(TAG, 'notification enabled=' + this.enabled);
      return this.enabled;
    } catch (error) {
      Logger.warn(TAG, 'requestEnableNotification failed ' + JSON.stringify(error));
      this.enabled = false;
      return false;
    }
  }

  /** 录制中的常驻通知。id 固定，重复发布即更新。 */
  async showRecording(sport: Sport, durationS: number, distanceM: number, paused: boolean): Promise<void> {
    if (this.context === null) {
      return;
    }
    const sportName = Format.sportName(sport);
    try {
      const request: notificationManager.NotificationRequest = {
        id: RECORDING_NOTIFICATION_ID,
        content: {
          notificationContentType: notificationManager.ContentType.NOTIFICATION_CONTENT_BASIC_TEXT,
          normal: {
            title: paused ? sportName + '已暂停' : '正在记录' + sportName,
            text: '已运动 ' + Format.clock(durationS) + ' · ' + Format.distance(distanceM)
          }
        },
        isOngoing: true,
        isUnremovable: true
      };
      const agent = await this.buildAgent('workout', RECORDING_NOTIFICATION_ID);
      if (agent !== null) {
        request.wantAgent = agent;
      }
      await notificationManager.publish(request);
    } catch (error) {
      Logger.warn(TAG, 'publish recording failed ' + JSON.stringify(error));
    }
  }

  /** 结束运动后清掉常驻通知。 */
  async hideRecording(): Promise<void> {
    try {
      await notificationManager.cancel(RECORDING_NOTIFICATION_ID);
    } catch (error) {
      Logger.warn(TAG, 'cancel recording failed ' + JSON.stringify(error));
    }
  }

  /** 领地被覆盖的系统通知。文案与应用内通知同一句。 */
  async showTerritoryLost(item: NotificationItem): Promise<void> {
    if (this.context === null) {
      return;
    }
    try {
      const text = item.event === 'whole_lost'
        ? Copy.lostWhole(item.counterPartyNickname, item.areaM2, item.sport)
        : Copy.lostPartial(item.counterPartyNickname, item.areaM2, item.sport);
      const id = NotificationService.notificationId(item.id);
      const request: notificationManager.NotificationRequest = {
        id: id,
        content: {
          notificationContentType: notificationManager.ContentType.NOTIFICATION_CONTENT_BASIC_TEXT,
          normal: {
            title: '领地变化',
            text: text
          }
        },
        tapDismissed: true
      };
      const agent = await this.buildAgent('notifications', id);
      if (agent !== null) {
        request.wantAgent = agent;
      }
      await notificationManager.publish(request);
    } catch (error) {
      Logger.warn(TAG, 'publish territory lost failed ' + JSON.stringify(error));
    }
  }

  /** 刷新未读数，失败静默（地图角标不是关键路径）。 */
  async refreshUnread(): Promise<void> {
    try {
      const response = await ApiClient.get().notifications(1);
      AppStore.get().setUnread(response.unread);
    } catch (error) {
      Logger.warn(TAG, 'refreshUnread failed ' + JSON.stringify(error));
    }
  }

  /** 点按通知回到应用中对应页面。失败返回 null，通知不带跳转也能发。 */
  private async buildAgent(route: string, requestCode: number): Promise<WantAgent | null> {
    try {
      const info: wantAgent.WantAgentInfo = {
        wants: [
          {
            bundleName: BUNDLE_NAME,
            abilityName: ABILITY_NAME,
            parameters: { route: route }
          }
        ],
        actionType: wantAgent.OperationType.START_ABILITY,
        requestCode: requestCode,
        wantAgentFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG]
      };
      return await wantAgent.getWantAgent(info);
    } catch (error) {
      Logger.warn(TAG, 'getWantAgent failed ' + JSON.stringify(error));
      return null;
    }
  }

  /** 业务 id → 稳定的通知 id，落在 [2000, 102000)。 */
  private static notificationId(businessId: string): number {
    let hash = 0;
    for (let i = 0; i < businessId.length; i++) {
      hash = (hash * 31 + businessId.charCodeAt(i)) % 2147483647;
    }
    return Math.abs(hash) % TERRITORY_NOTIFICATION_RANGE + TERRITORY_NOTIFICATION_BASE;
  }
}
