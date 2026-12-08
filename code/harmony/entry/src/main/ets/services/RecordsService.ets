import { LocalSession } from './LocalSession';
import { LocalDb } from './LocalDb';
import { AppStore } from './AppStore';
import { ApiClient } from './ApiClient';
import { SessionSummary } from '../common/Types';
import { SettlementService } from './SettlementService';
import { EventBus, Events } from '../utils/EventBus';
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

  /**
   * 只读本机记录：先渲染，不等云端。
   * 运动结束后的记录在 Tracker.finish 里已经落盘，这里应该立刻能看到。
   */
  async listLocal(limit: number): Promise<LocalSession[]> {
    try {
      const user = AppStore.get().user;
      if (user === null) {
        throw new AppError('UNAUTHORIZED', '请先登录');
      }
      const deletedIds = await this.deletedIds(user.id);
      const sessions = await LocalDb.get().listSessions(user.id, limit);
      const finished: LocalSession[] = [];
      for (const session of sessions) {
        if (session.status === 'finished' && !deletedIds.has(session.serverId)) {
          finished.push(session);
        }
      }
      finished.sort((a: LocalSession, b: LocalSession): number => b.startedAtMs - a.startedAtMs);
      return finished.slice(0, limit);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('DB', '读取运动记录失败');
    }
  }

  /**
   * 拉云端记录补齐本机（换机 / 重装）。不阻塞列表渲染：
   * 页面先用 listLocal 出内容，这个方法在后台跑，补到新记录时发事件让页面重读本机。
   */
  async syncCloud(limit: number): Promise<number> {
    const user = AppStore.get().user;
    if (user === null) {
      return 0;
    }
    const deletedIds = await this.deletedIds(user.id);
    const local = await this.listLocal(limit);
    let imported = 0;
    try {
      const page = await ApiClient.get().listSessions(limit);
      for (const summary of page.sessions) {
        if (summary.status !== 'finished' || deletedIds.has(summary.id)) {
          continue;
        }
        const existing = local.find((item: LocalSession) => item.serverId === summary.id);
        if (existing !== undefined) {
          this.applySummary(existing, summary);
          await LocalDb.get().saveSession(existing);
          continue;
        }
        const cloud = this.fromCloud(summary, user.id);
        await LocalDb.get().saveSession(cloud);
        imported++;
      }
    } catch (error) {
      Logger.warn(TAG, 'cloud sessions unavailable: ' + JSON.stringify(error));
    }
    if (imported > 0) {
      EventBus.emit(Events.SESSIONS, 'cloud');
    }
    return imported;
  }

  private async deletedIds(userId: string): Promise<Set<string>> {
    // 本机删过的云端记录：不能再从 /sessions 补回来。
    const ids: Set<string> = new Set<string>();
    try {
      for (const serverId of await LocalDb.get().listDeletedSessionIds(userId)) {
        ids.add(serverId);
      }
    } catch (error) {
      Logger.warn(TAG, 'listDeletedSessionIds failed ' + JSON.stringify(error));
    }
    return ids;
  }

  private applySummary(session: LocalSession, summary: SessionSummary): void {
    const started = Date.parse(summary.startedAt);
    const ended = summary.endedAt !== null ? Date.parse(summary.endedAt) : started;
    session.sport = summary.sport;
    session.startedAtMs = Number.isFinite(started) ? started : session.startedAtMs;
    session.endedAtMs = Number.isFinite(ended) ? ended : session.endedAtMs;
    session.status = 'finished';
    session.distanceM = summary.distanceM;
    session.durationS = summary.durationS;
    session.movingDurationS = summary.movingDurationS;
    session.result = summary.result;
    session.netGainM2 = summary.netGainM2;
    session.gainedFromOthersM2 = summary.gainedFromOthersM2;
    session.grantedAreaM2 = summary.grantedAreaM2;
    session.reason = summary.reason ?? '';
    session.territoryId = summary.territoryId ?? '';
    if (summary.preview !== undefined && summary.preview.length > 0) {
      session.previewJson = JSON.stringify(summary.preview);
    }
    session.pendingSync = false;
    session.finishPending = false;
    session.updatedAtMs = Date.now();
  }

  private fromCloud(summary: SessionSummary, userId: string): LocalSession {
    const session = new LocalSession();
    session.id = 'cloud-' + summary.id;
    session.serverId = summary.id;
    session.userId = userId;
    session.pointsJson = '[]';
    session.geometryJson = '';
    this.applySummary(session, summary);
    return session;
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
      if (session.serverId.length > 0 && session.pointsJson === '[]') {
        // 云端记录本机只有摘要；打开详情时补轨迹点。
        try {
          const remote = await ApiClient.get().sessionDetail(session.serverId);
          session.pointsJson = JSON.stringify(remote.points);
          this.applySummary(session, remote.session);
          await LocalDb.get().saveSession(session);
        } catch (error) {
          Logger.warn(TAG, 'cloud detail unavailable: ' + JSON.stringify(error));
        }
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
   *
   * 「本机删了、云端还在」会被下一次列表刷新补回来，所以删完立刻写一条
   * 墓碑（deleted_session），云端合并时跳过它；服务端删除是尽力而为。
   */
  async delete(localId: string): Promise<void> {
    try {
      const session = await LocalDb.get().getSession(localId);
      if (session === null) {
        return;
      }
      await LocalDb.get().deleteSession(localId);
      if (session.serverId.length > 0) {
        try {
          await LocalDb.get().markSessionDeleted(session.serverId, session.userId);
        } catch (markError) {
          Logger.warn(TAG, 'mark deleted failed: ' + JSON.stringify(markError));
        }
        // 服务端删记录只是尽力而为：不等待、不撤销领地，失败只记日志。
        ApiClient.get().deleteSession(session.serverId).catch((error: Error) => {
          Logger.warn(TAG, 'server record delete failed: ' + JSON.stringify(error));
        });
      }
      // 通知列表刷新：从详情页删除后是 pop 回来的，记录页不会自己重新加载。
      EventBus.emit(Events.SESSIONS, localId);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('DB', '删除记录失败');
    }
  }
}
