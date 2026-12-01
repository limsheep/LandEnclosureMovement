/**
 * 结算服务（CONTRACTS 第 8 节）。
 *
 * 一次提交的完整链路：确保服务端会话 → 补传剩余点 → finish → 把服务端结果写回本机。
 * 结算结果以服务端为准；离线时只把 result 标成 offline 并保持 pendingSync，不改别的数字。
 *
 * 依赖方向：只依赖 ApiClient / LocalDb / AuthService / TerritoryService / AppStore。
 * 不导入 Tracker，也不导入 SyncService，避免 Tracker ↔ Settlement ↔ Sync 成环。
 */

import { TerritoryResult, TrackPoint } from '../common/Types';
import { TrackPolicy } from '../common/SportConfig';
import { Events, EventBus } from '../utils/EventBus';
import { AppError, Logger } from '../utils/Logger';
import { ApiClient } from './ApiClient';
import { AppStore } from './AppStore';
import { AuthService } from './AuthService';
import { Haptics } from './Haptics';
import { LocalDb } from './LocalDb';
import { LocalSession, SessionCodec } from './LocalSession';
import { TerritoryService } from './TerritoryService';

const TAG: string = 'Settlement';

/** 错误码：网络不可用（ApiClient 约定，见 CONTRACTS 第 3 节）。 */
const CODE_NETWORK: string = 'NETWORK';
const CODE_UNAUTHORIZED: string = 'UNAUTHORIZED';
const CODE_SESSION_ACTIVE: string = 'SESSION_ACTIVE';

export class SettlementService {
  private static instance: SettlementService | null = null;

  /** 同一个 localId 正在提交时忽略重复调用。 */
  private inFlight: Map<string, boolean> = new Map<string, boolean>();

  static get(): SettlementService {
    if (SettlementService.instance === null) {
      SettlementService.instance = new SettlementService();
    }
    return SettlementService.instance;
  }

  /**
   * 尽力提交一场已结束的运动。任何失败都不抛，结果落在 LocalSession 上。
   * 页面不要 await 到阻塞：拿 localId 后观察 Events.SESSIONS。
   */
  async submit(localSessionId: string): Promise<void> {
    if (localSessionId.length === 0) {
      return;
    }
    if (this.inFlight.get(localSessionId) === true) {
      Logger.info(TAG, 'submit ignored, already in flight: ' + localSessionId);
      return;
    }
    this.inFlight.set(localSessionId, true);
    try {
      await this.submitOnce(localSessionId);
    } catch (error) {
      Logger.error(TAG, 'submit threw: ' + JSON.stringify(error));
    } finally {
      this.inFlight.delete(localSessionId);
      EventBus.emit(Events.SESSIONS, localSessionId);
    }
  }

  /** 网络恢复后重试所有还没结算成功的记录。串行，避免并发写同一条。 */
  async retryPending(): Promise<void> {
    const store = AppStore.get();
    const user = store.user;
    if (user === null) {
      return;
    }
    let list: LocalSession[] = [];
    try {
      list = await LocalDb.get().listSessions(user.id, 100);
    } catch (error) {
      Logger.error(TAG, 'listSessions failed ' + JSON.stringify(error));
      return;
    }
    for (const session of list) {
      if (session.status !== 'finished') {
        continue;
      }
      if (!session.finishPending) {
        continue;
      }
      await this.submit(session.id);
    }
  }

  private async submitOnce(localSessionId: string): Promise<void> {
    let loaded: LocalSession | null = null;
    try {
      loaded = await LocalDb.get().getSession(localSessionId);
    } catch (error) {
      Logger.error(TAG, 'getSession failed ' + JSON.stringify(error));
      return;
    }
    if (loaded === null) {
      Logger.warn(TAG, 'session not found: ' + localSessionId);
      return;
    }
    const session = loaded;
    if (session.status !== 'finished') {
      Logger.warn(TAG, 'session not finished, skip: ' + session.id);
      return;
    }
    if (!session.finishPending && !session.pendingSync) {
      return;
    }

    // 1. 确保服务端会话。离线开始的那场在这里补建。
    if (session.serverId.length === 0) {
      const ready = await this.ensureServerSession(session);
      if (!ready) {
        return;
      }
    }

    const points = SessionCodec.decodePoints(session.pointsJson);

    // 2. 补传剩余点。网络失败直接进离线分支；其它错误继续走 finish（finish 会带全量点）。
    const networkOk = await this.uploadRemaining(session, points);
    if (!networkOk) {
      await this.markOffline(session, 'upload points failed');
      return;
    }

    // 3. finish 并写回结果。
    const endedAtIso = SettlementService.isoOf(session.endedAtMs);
    try {
      const response = await ApiClient.get().finishSession(session.serverId, endedAtIso, points);
      session.result = response.result;
      session.netGainM2 = response.netGainM2;
      session.gainedFromOthersM2 = response.gainedFromOthersM2;
      session.grantedAreaM2 = response.grantedAreaM2;
      session.layerTotalM2 = response.layerTotalM2;
      session.transferredWholeCount = response.transferredWholeCount;
      session.reason = response.reason !== null ? response.reason : '';
      session.geometryJson = response.geometry !== null ? JSON.stringify(response.geometry) : '';
      session.pendingSync = false;
      session.finishPending = false;
      session.uploadedSeq = Math.max(session.uploadedSeq, points.length);
      session.updatedAtMs = Date.now();
      await this.saveQuietly(session);
      Logger.info(TAG, 'settled ' + session.id + ' result=' + session.result +
        ' netGain=' + session.netGainM2);
      if (session.result === TerritoryResult.Granted) {
        Haptics.granted();
      }
      await this.refreshCaches(session);
    } catch (error) {
      // 不把异常对象往别处传：ArkTS 的 catch 变量类型不可标注，就地收敛成错误码。
      let code = '';
      let message = '服务端没有通过这次结算';
      if (error instanceof AppError) {
        code = error.code;
        message = error.message;
      } else if (error instanceof Error) {
        message = error.message;
      }
      if (code === CODE_NETWORK) {
        await this.markOffline(session, 'network error on finish');
        return;
      }
      if (code === CODE_UNAUTHORIZED) {
        // 登录态失效：保留待同步，重新登录后由 SyncService 补
        Logger.warn(TAG, 'finish unauthorized, keep pending: ' + session.id);
        await this.markPending(session);
        return;
      }
      // 其它 4xx：点列无效、跨层、无权限等，服务端已经明确拒绝，不再重试
      session.result = TerritoryResult.Rejected;
      session.reason = message;
      session.pendingSync = false;
      session.finishPending = false;
      session.updatedAtMs = Date.now();
      await this.saveQuietly(session);
      Logger.error(TAG, 'finish rejected ' + code + ' for ' + session.id);
    }
  }

  /** 建服务端会话。返回 true 表示 serverId 可用。 */
  private async ensureServerSession(session: LocalSession): Promise<boolean> {
    try {
      const summary = await ApiClient.get().createSession(session.sport);
      if (summary !== null && summary.id.length > 0) {
        session.serverId = summary.id;
        session.updatedAtMs = Date.now();
        await this.saveQuietly(session);
        Logger.info(TAG, 'server session created for ' + session.id + ': ' + summary.id);
        return true;
      }
      await this.markPending(session);
      return false;
    } catch (error) {
      let code = '';
      if (error instanceof AppError) {
        code = error.code;
      }
      if (code === CODE_NETWORK) {
        await this.markOffline(session, 'createSession network error');
        return false;
      }
      if (code === CODE_SESSION_ACTIVE) {
        // 服务端还有一场进行中的会话。契约里没有“查询并结束他人会话”的方法，
        // 这里只记日志并保持待同步，不动结果，避免把用户的圈记成失败。
        Logger.warn(TAG, 'server has an active session, keep pending: ' + session.id);
        await this.markPending(session);
        return false;
      }
      Logger.warn(TAG, 'createSession rejected ' + code + ', keep pending: ' + session.id);
      await this.markPending(session);
      return false;
    }
  }

  /** 按 uploadedSeq 断点补传。返回 false 仅表示网络不可用。 */
  private async uploadRemaining(session: LocalSession, points: TrackPoint[]): Promise<boolean> {
    if (session.serverId.length === 0) {
      return false;
    }
    let start = Math.max(0, Math.min(session.uploadedSeq, points.length));
    while (start < points.length) {
      const end = Math.min(start + TrackPolicy.UPLOAD_BATCH_POINTS, points.length);
      const batch = points.slice(start, end);
      if (batch.length === 0) {
        break;
      }
      try {
        const nextSeq = await ApiClient.get().appendPoints(session.serverId, start, batch);
        start = nextSeq > start ? Math.min(nextSeq, points.length) : end;
        session.uploadedSeq = start;
        session.updatedAtMs = Date.now();
        await this.saveQuietly(session);
      } catch (error) {
        let code = '';
        if (error instanceof AppError) {
          code = error.code;
        }
        if (code === CODE_NETWORK) {
          return false;
        }
        Logger.warn(TAG, 'appendPoints rejected ' + code + ', continue to finish');
        return true;
      }
    }
    return true;
  }

  /** 离线：结果是待确认，finishPending 保持 true，等网络恢复补提交。 */
  private async markOffline(session: LocalSession, reason: string): Promise<void> {
    session.result = TerritoryResult.Offline;
    session.pendingSync = true;
    session.finishPending = true;
    session.updatedAtMs = Date.now();
    await this.saveQuietly(session);
    Logger.warn(TAG, 'offline, keep pending: ' + session.id + ' (' + reason + ')');
  }

  /** 暂时提交不了（比如服务端会话冲突、登录态失效）：不改结果，保持待同步。 */
  private async markPending(session: LocalSession): Promise<void> {
    session.pendingSync = true;
    session.finishPending = true;
    session.updatedAtMs = Date.now();
    await this.saveQuietly(session);
  }

  private async saveQuietly(session: LocalSession): Promise<void> {
    try {
      await LocalDb.get().saveSession(session);
    } catch (error) {
      Logger.error(TAG, 'saveSession failed ' + JSON.stringify(error));
    }
  }

  /** 结算成功后刷新“我的”数据与地图缓存。领地缓存以服务端为准，不做手工清空。 */
  private async refreshCaches(session: LocalSession): Promise<void> {
    try {
      await AuthService.get().refreshMe();
    } catch (error) {
      Logger.warn(TAG, 'refreshMe failed ' + JSON.stringify(error));
    }
    try {
      await TerritoryService.get().drawCached(session.sport);
    } catch (error) {
      Logger.warn(TAG, 'drawCached failed ' + JSON.stringify(error));
    }
  }

  private static isoOf(endedAtMs: number): string {
    const ms = endedAtMs > 0 ? endedAtMs : Date.now();
    return new Date(ms).toISOString();
  }
}
