import { LocalSession } from './LocalSession';
import { LocalDb } from './LocalDb';
import { AppStore } from './AppStore';
import { ApiClient } from './ApiClient';
import { SettlementService } from './SettlementService';
import { AppError, Logger } from '../utils/Logger';

const TAG: string = 'RecordsService';

/**
 * 运动记录列表 / 详情 / 删除。
 *
 * 记录是日志，领地是地图状态：删除记录只删本机行并通知服务端删记录，
 * 不碰任何领地接口，也不清领地缓存（PRD D7 / FR-6）。
 */
export class RecordsService {
  private static instance: RecordsService | null = null;

  static get(): RecordsService {
    if (RecordsService.instance === null) {
      RecordsService.instance = new RecordsService();
    }
    return RecordsService.instance;
  }

  /** 记录列表只展示已结束的运动，按开始时间倒序。 */
  async list(limit: number): Promise<LocalSession[]> {
    try {
      const user = AppStore.get().user;
      if (user === null) {
        throw new AppError('UNAUTHORIZED', '请先登录');
      }
      const sessions = await LocalDb.get().listSessions(user.id, limit);
      const finished: LocalSession[] = [];
      for (const session of sessions) {
        if (session.status === 'finished') {
          finished.push(session);
        }
      }
      finished.sort((a: LocalSession, b: LocalSession): number => b.startedAtMs - a.startedAtMs);
      return finished;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('DB', '读取运动记录失败');
    }
  }

  /**
   * 详情。已结束但还没拿到服务端结果的记录，打开详情时顺手补一次结算；
   * 不阻塞页面，结果通过 Events.SESSIONS 回来后再刷新。
   */
  async detail(localId: string): Promise<LocalSession | null> {
    try {
      const session = await LocalDb.get().getSession(localId);
      if (session === null) {
        return null;
      }
      if (session.pendingSync && session.finishPending && session.serverId.length > 0) {
        // 不 await：详情页先显示“待确认”，结算完成后 SettlementService 会发
        // Events.SESSIONS，页面再刷新。离线时也不会把详情页卡住 15 秒。
        SettlementService.get().submit(localId).catch((error: Error) => {
          Logger.warn(TAG, 'settle on detail failed: ' + JSON.stringify(error));
        });
      }
      return session;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('DB', '读取运动记录失败');
    }
  }

  /**
   * 删除记录。本机先删；有 serverId 时通知服务端删记录，失败只记日志，
   * 不阻塞本机删除，也不撤销任何已经生效的领地。
   */
  async delete(localId: string): Promise<void> {
    try {
      const session = await LocalDb.get().getSession(localId);
      if (session === null) {
        return;
      }
      await LocalDb.get().deleteSession(localId);
      if (session.serverId.length > 0) {
        // 服务端删记录只是尽力而为：不等待、不撤销领地，失败只记日志。
        ApiClient.get().deleteSession(session.serverId).catch((error: Error) => {
          Logger.warn(TAG, 'server record delete failed: ' + JSON.stringify(error));
        });
      }
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('DB', '删除记录失败');
    }
  }
}
