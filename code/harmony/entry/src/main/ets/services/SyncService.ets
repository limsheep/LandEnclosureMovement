/**
 * 同步服务（CONTRACTS 第 9 节）。
 *
 * 只做三件事：网络从无到有时补提交结算、刷新“我的”、刷新未读数。
 * start() 幂等；EntryAbility 每次回前台都会调它。
 * 不阻塞 UI：所有工作都在 flush 里 try/catch，页面通过 Events 收到刷新。
 *
 * 注意：NetworkKit 的网络事件挂在 NetConnection 实例上（connection.createNetConnection()
 * 之后 register），不是模块级的 connection.on，这一点与早期的 @ohos.net.connection 不同。
 */

import { BusinessError } from '@kit.BasicServicesKit';
import { connection } from '@kit.NetworkKit';
import { Events, EventBus } from '../utils/EventBus';
import { Logger } from '../utils/Logger';
import { AuthService } from './AuthService';
import { NotificationService } from './NotificationService';
import { SettlementService } from './SettlementService';

const TAG: string = 'SyncService';

export class SyncService {
  private static instance: SyncService | null = null;

  private started: boolean = false;
  private online: boolean = true;
  private flushing: boolean = false;
  private netConnection: connection.NetConnection | null = null;

  static get(): SyncService {
    if (SyncService.instance === null) {
      SyncService.instance = new SyncService();
    }
    return SyncService.instance;
  }

  /** 注册网络监听，并立即补一次。重复调用只补一次，不重复注册。 */
  start(): void {
    if (this.started) {
      this.flushQuietly();
      return;
    }
    this.started = true;
    try {
      const netConnection = connection.createNetConnection();
      netConnection.on('netAvailable', (data: connection.NetHandle) => {
        this.handleAvailable(data);
      });
      netConnection.on('netLost', (data: connection.NetHandle) => {
        this.handleLost(data);
      });
      netConnection.register((error: BusinessError) => {
        if (error) {
          Logger.warn(TAG, 'network register failed ' + JSON.stringify(error));
          return;
        }
        Logger.info(TAG, 'network monitor registered');
      });
      this.netConnection = netConnection;
    } catch (error) {
      Logger.warn(TAG, 'register network monitor failed ' + JSON.stringify(error));
    }
    this.refreshOnlineOnce();
    this.flushQuietly();
  }

  /**
   * 启动时先问一次系统当前有没有默认网络。
   * 监听只在状态变化时回调，冷启动就断网的设备否则会一直以为自己在网上。
   */
  private refreshOnlineOnce(): void {
    const run = async (): Promise<void> => {
      try {
        const net = await connection.getDefaultNet();
        this.online = net !== null && net.netId !== 0;
      } catch (error) {
        Logger.warn(TAG, 'getDefaultNet failed ' + JSON.stringify(error));
        return;
      }
      EventBus.emit(Events.NETWORK, this.online ? 'online' : 'offline');
    };
    run();
  }

  /** 取消网络监听。退出登录或应用销毁时可调，正常流程不需要。 */
  stop(): void {
    const netConnection = this.netConnection;
    if (netConnection === null) {
      return;
    }
    this.netConnection = null;
    this.started = false;
    try {
      netConnection.unregister((error: BusinessError) => {
        if (error) {
          Logger.warn(TAG, 'network unregister failed ' + JSON.stringify(error));
        }
      });
    } catch (error) {
      Logger.warn(TAG, 'unregister network monitor failed ' + JSON.stringify(error));
    }
  }

  /** 补传点、重试 finish、刷新 me 与未读数。同一时间只跑一份。 */
  async flush(): Promise<void> {
    if (this.flushing) {
      return;
    }
    if (!AuthService.get().isLoggedIn()) {
      return;
    }
    this.flushing = true;
    try {
      try {
        await SettlementService.get().retryPending();
      } catch (error) {
        Logger.warn(TAG, 'retryPending failed ' + JSON.stringify(error));
      }
      try {
        await AuthService.get().refreshMe();
      } catch (error) {
        Logger.warn(TAG, 'refreshMe failed ' + JSON.stringify(error));
      }
      try {
        await NotificationService.get().refreshUnread();
      } catch (error) {
        Logger.warn(TAG, 'refreshUnread failed ' + JSON.stringify(error));
      }
    } finally {
      this.flushing = false;
    }
  }

  /** 当前是否有网。弱网下 netAvailable 可能晚到，仅作展示判断。 */
  isOnline(): boolean {
    return this.online;
  }

  private handleAvailable(data: connection.NetHandle): void {
    const wasOffline = !this.online;
    this.online = true;
    Logger.info(TAG, 'network available netId=' + data.netId);
    if (wasOffline) {
      EventBus.emit(Events.NETWORK, 'online');
      this.flushQuietly();
    }
  }

  private handleLost(data: connection.NetHandle): void {
    this.online = false;
    Logger.info(TAG, 'network lost netId=' + data.netId);
    EventBus.emit(Events.NETWORK, 'offline');
  }

  private flushQuietly(): void {
    this.flush().catch((error: Error) => {
      Logger.warn(TAG, 'flush rejected ' + JSON.stringify(error));
    });
  }
}
