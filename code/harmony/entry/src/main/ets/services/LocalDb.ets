import { relationalStore } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { LocalSession } from './LocalSession';
import { parseResult, parseSport, Sport } from '../common/Types';
import { AppError, Logger } from '../utils/Logger';

const TAG: string = 'LocalDb';

const TABLE_SESSION: string = 'local_session';
const TABLE_TERRITORY: string = 'territory_cache';
const TABLE_DELETED: string = 'deleted_session';

/**
 * 本机 RDB。一行一次运动，点列以 JSON 文本保存。
 * 所有方法在失败时抛 AppError('DB', ...)，页面只展示可读短句。
 */
export class LocalDb {
  private static readonly DB_NAME: string = 'land.db';
  private static readonly CREATE_SESSION: string =
    'CREATE TABLE IF NOT EXISTS local_session (' +
      'id TEXT PRIMARY KEY, server_id TEXT, user_id TEXT, sport TEXT, ' +
      'started_at INTEGER, ended_at INTEGER, status TEXT, distance REAL, duration INTEGER, ' +
      'moving_duration INTEGER, result TEXT, net_gain REAL, gained_others REAL, granted_area REAL, ' +
      'layer_total REAL, whole_count INTEGER, reason TEXT, pending_sync INTEGER, points_json TEXT, ' +
      'preview_json TEXT, ' +
      'uploaded_seq INTEGER, finish_pending INTEGER, geometry_json TEXT, ' +
      'affected_count INTEGER, season_points INTEGER, season_rank INTEGER, updated_at INTEGER)';
  private static readonly CREATE_TERRITORY: string =
    'CREATE TABLE IF NOT EXISTS territory_cache (' +
      'sport TEXT PRIMARY KEY, payload TEXT, updated_at INTEGER)';
  /**
   * 本机删除过的云端记录（墓碑）。记录列表会从 /sessions 补回本机没有的云端记录，
   * 没有墓碑时，刚删掉的那条会被下一次刷新原样补回来。
   */
  private static readonly CREATE_DELETED: string =
    'CREATE TABLE IF NOT EXISTS deleted_session (' +
      'server_id TEXT PRIMARY KEY, user_id TEXT, deleted_at INTEGER)';

  private static instance: LocalDb | null = null;

  private store: relationalStore.RdbStore | null = null;
  private context: common.UIAbilityContext | null = null;
  private initCalled: boolean = false;

  static get(): LocalDb {
    if (LocalDb.instance === null) {
      LocalDb.instance = new LocalDb();
    }
    return LocalDb.instance;
  }

  async init(context: common.UIAbilityContext): Promise<void> {
    if (this.initCalled) {
      return;
    }
    this.initCalled = true;
    this.context = context;
    try {
      const config: relationalStore.StoreConfig = {
        name: LocalDb.DB_NAME,
        securityLevel: relationalStore.SecurityLevel.S1
      };
      const store = await relationalStore.getRdbStore(context, config);
      this.store = store;
      await store.executeSql(LocalDb.CREATE_SESSION);
      await store.executeSql(LocalDb.CREATE_TERRITORY);
      await store.executeSql(LocalDb.CREATE_DELETED);
      // 老库没有 preview_json：补一列（已存在时报错，忽略）。
      try {
        await store.executeSql('ALTER TABLE local_session ADD COLUMN preview_json TEXT');
      } catch (error) {
        Logger.info(TAG, 'preview_json already present');
      }
      try {
        await store.executeSql('ALTER TABLE local_session ADD COLUMN affected_count INTEGER');
      } catch (error) {
        Logger.info(TAG, 'affected_count already present');
      }
      try {
        await store.executeSql('ALTER TABLE local_session ADD COLUMN season_points INTEGER');
      } catch (error) {
        Logger.info(TAG, 'season_points already present');
      }
      try {
        await store.executeSql('ALTER TABLE local_session ADD COLUMN season_rank INTEGER');
      } catch (error) {
        Logger.info(TAG, 'season_rank already present');
      }
      Logger.info(TAG, 'local db ready');
    } catch (error) {
      this.initCalled = false;
      this.store = null;
      Logger.error(TAG, 'init failed: ' + JSON.stringify(error));
      throw new AppError('DB', '本机数据库初始化失败');
    }
  }

  /** AuthService 读 preferences 需要 Context；由 EntryAbility 在启动时注入。 */
  getContext(): common.UIAbilityContext | null {
    return this.context;
  }

  async saveSession(session: LocalSession): Promise<void> {
    try {
      const store = this.requireStore();
      const row: relationalStore.ValuesBucket = this.toRow(session);
      await store.insert(TABLE_SESSION, row, relationalStore.ConflictResolution.ON_CONFLICT_REPLACE);
    } catch (error) {
      throw this.dbError('保存运动记录失败', error);
    }
  }

  async getSession(id: string): Promise<LocalSession | null> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_SESSION);
      predicates.equalTo('id', id);
      const resultSet = await store.query(predicates);
      try {
        if (!resultSet.goToNextRow()) {
          return null;
        }
        return this.fromRow(resultSet);
      } finally {
        resultSet.close();
      }
    } catch (error) {
      throw this.dbError('读取运动记录失败', error);
    }
  }

  async getActiveSession(userId: string): Promise<LocalSession | null> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_SESSION);
      predicates.equalTo('user_id', userId);
      predicates.equalTo('status', 'active');
      predicates.orderByDesc('started_at');
      predicates.limitAs(1);
      const resultSet = await store.query(predicates);
      try {
        if (!resultSet.goToNextRow()) {
          return null;
        }
        return this.fromRow(resultSet);
      } finally {
        resultSet.close();
      }
    } catch (error) {
      throw this.dbError('读取进行中的运动失败', error);
    }
  }

  async listSessions(userId: string, limit: number): Promise<LocalSession[]> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_SESSION);
      predicates.equalTo('user_id', userId);
      predicates.orderByDesc('started_at');
      if (limit > 0) {
        predicates.limitAs(limit);
      }
      const resultSet = await store.query(predicates);
      const list: LocalSession[] = [];
      try {
        while (resultSet.goToNextRow()) {
          list.push(this.fromRow(resultSet));
        }
      } finally {
        resultSet.close();
      }
      return list;
    } catch (error) {
      throw this.dbError('读取运动记录列表失败', error);
    }
  }

  async deleteSession(id: string): Promise<void> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_SESSION);
      predicates.equalTo('id', id);
      await store.delete(predicates);
    } catch (error) {
      throw this.dbError('删除运动记录失败', error);
    }
  }

  /**
   * 记下「这条云端记录已经在本地删掉了」。
   * serverId 为空（还没上传过的本机记录）不用记，删掉就没了。
   */
  async markSessionDeleted(serverId: string, userId: string): Promise<void> {
    if (serverId.length === 0) {
      return;
    }
    try {
      const store = this.requireStore();
      const row: relationalStore.ValuesBucket = {
        'server_id': serverId,
        'user_id': userId,
        'deleted_at': Date.now()
      };
      await store.insert(TABLE_DELETED, row, relationalStore.ConflictResolution.ON_CONFLICT_REPLACE);
    } catch (error) {
      throw this.dbError('记录删除标记失败', error);
    }
  }

  /** 该账号在本机删过的云端记录 id，云端合并时要跳过。 */
  async listDeletedSessionIds(userId: string): Promise<string[]> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_DELETED);
      predicates.equalTo('user_id', userId);
      const resultSet = await store.query(predicates);
      const list: string[] = [];
      try {
        while (resultSet.goToNextRow()) {
          const value = this.readString(resultSet, 'server_id');
          if (value.length > 0) {
            list.push(value);
          }
        }
      } finally {
        resultSet.close();
      }
      return list;
    } catch (error) {
      throw this.dbError('读取记录删除标记失败', error);
    }
  }

  /** 该账号的删除标记（退出登录 / 注销时一起清）。 */
  async clearDeletedSessionIds(userId: string): Promise<void> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_DELETED);
      predicates.equalTo('user_id', userId);
      await store.delete(predicates);
    } catch (error) {
      throw this.dbError('清理记录删除标记失败', error);
    }
  }

  async saveTerritoryCache(sport: Sport, payload: string): Promise<void> {
    try {
      const store = this.requireStore();
      const row: relationalStore.ValuesBucket = {
        'sport': sport,
        'payload': payload,
        'updated_at': Date.now()
      };
      await store.insert(TABLE_TERRITORY, row, relationalStore.ConflictResolution.ON_CONFLICT_REPLACE);
    } catch (error) {
      throw this.dbError('保存领地缓存失败', error);
    }
  }

  async getTerritoryCache(sport: Sport): Promise<string | null> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_TERRITORY);
      predicates.equalTo('sport', sport);
      const resultSet = await store.query(predicates);
      try {
        if (!resultSet.goToNextRow()) {
          return null;
        }
        const value = this.readString(resultSet, 'payload');
        return value.length > 0 ? value : null;
      } finally {
        resultSet.close();
      }
    } catch (error) {
      throw this.dbError('读取领地缓存失败', error);
    }
  }

  /** 放弃领地后用：该层缓存作废，下次首帧不画旧几何。 */
  async clearTerritoryCache(sport: Sport): Promise<void> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_TERRITORY);
      predicates.equalTo('sport', sport);
      await store.delete(predicates);
    } catch (error) {
      throw this.dbError('清除领地缓存失败', error);
    }
  }

  /** 注销 / 换账号：只清该账号的本机运动记录与删除标记，不动公共领地缓存。 */
  async wipeUser(userId: string): Promise<void> {
    try {
      const store = this.requireStore();
      const predicates = new relationalStore.RdbPredicates(TABLE_SESSION);
      predicates.equalTo('user_id', userId);
      await store.delete(predicates);
      const deleted = new relationalStore.RdbPredicates(TABLE_DELETED);
      deleted.equalTo('user_id', userId);
      await store.delete(deleted);
    } catch (error) {
      throw this.dbError('清理本机账号数据失败', error);
    }
  }

  private requireStore(): relationalStore.RdbStore {
    if (this.store === null) {
      throw new AppError('DB', '本机数据库还没有准备好');
    }
    return this.store;
  }

  private toRow(session: LocalSession): relationalStore.ValuesBucket {
    const row: relationalStore.ValuesBucket = {
      'id': session.id,
      'server_id': session.serverId,
      'user_id': session.userId,
      'sport': session.sport,
      'started_at': session.startedAtMs,
      'ended_at': session.endedAtMs,
      'status': session.status,
      'distance': session.distanceM,
      'duration': session.durationS,
      'moving_duration': session.movingDurationS,
      'result': session.result,
      'net_gain': session.netGainM2,
      'gained_others': session.gainedFromOthersM2,
      'granted_area': session.grantedAreaM2,
      'layer_total': session.layerTotalM2,
      'whole_count': session.transferredWholeCount,
      'reason': session.reason,
      'pending_sync': session.pendingSync ? 1 : 0,
      'points_json': session.pointsJson,
      'preview_json': session.previewJson,
      'uploaded_seq': session.uploadedSeq,
      'finish_pending': session.finishPending ? 1 : 0,
      'geometry_json': session.geometryJson,
      'affected_count': session.affectedTerritoryCount,
      'season_points': session.seasonPoints,
      'season_rank': session.seasonRank,
      'updated_at': session.updatedAtMs
    };
    return row;
  }

  private fromRow(resultSet: relationalStore.ResultSet): LocalSession {
    const session = new LocalSession();
    session.id = this.readString(resultSet, 'id');
    session.serverId = this.readString(resultSet, 'server_id');
    session.userId = this.readString(resultSet, 'user_id');
    session.sport = parseSport(this.readString(resultSet, 'sport'));
    session.startedAtMs = this.readLong(resultSet, 'started_at');
    session.endedAtMs = this.readLong(resultSet, 'ended_at');
    session.status = this.readString(resultSet, 'status');
    session.distanceM = this.readDouble(resultSet, 'distance');
    session.durationS = this.readLong(resultSet, 'duration');
    session.movingDurationS = this.readLong(resultSet, 'moving_duration');
    session.result = parseResult(this.readString(resultSet, 'result'));
    session.netGainM2 = this.readDouble(resultSet, 'net_gain');
    session.gainedFromOthersM2 = this.readDouble(resultSet, 'gained_others');
    session.grantedAreaM2 = this.readDouble(resultSet, 'granted_area');
    session.layerTotalM2 = this.readDouble(resultSet, 'layer_total');
    session.transferredWholeCount = this.readLong(resultSet, 'whole_count');
    session.reason = this.readString(resultSet, 'reason');
    session.pendingSync = this.readLong(resultSet, 'pending_sync') !== 0;
    session.pointsJson = this.readString(resultSet, 'points_json');
    session.previewJson = this.readString(resultSet, 'preview_json');
    session.uploadedSeq = this.readLong(resultSet, 'uploaded_seq');
    session.finishPending = this.readLong(resultSet, 'finish_pending') !== 0;
    session.geometryJson = this.readString(resultSet, 'geometry_json');
    session.affectedTerritoryCount = this.readLong(resultSet, 'affected_count');
    session.seasonPoints = this.readLong(resultSet, 'season_points');
    session.seasonRank = this.readLong(resultSet, 'season_rank');
    session.updatedAtMs = this.readLong(resultSet, 'updated_at');
    return session;
  }

  private readString(resultSet: relationalStore.ResultSet, column: string): string {
    try {
      const index = resultSet.getColumnIndex(column);
      if (index < 0 || resultSet.isColumnNull(index)) {
        return '';
      }
      return resultSet.getString(index);
    } catch (error) {
      throw this.dbError('读取数据库字段失败', error);
    }
  }

  private readLong(resultSet: relationalStore.ResultSet, column: string): number {
    try {
      const index = resultSet.getColumnIndex(column);
      if (index < 0 || resultSet.isColumnNull(index)) {
        return 0;
      }
      return resultSet.getLong(index);
    } catch (error) {
      throw this.dbError('读取数据库字段失败', error);
    }
  }

  private readDouble(resultSet: relationalStore.ResultSet, column: string): number {
    try {
      const index = resultSet.getColumnIndex(column);
      if (index < 0 || resultSet.isColumnNull(index)) {
        return 0;
      }
      return resultSet.getDouble(index);
    } catch (error) {
      throw this.dbError('读取数据库字段失败', error);
    }
  }

  private dbError(action: string, error: Object): AppError {
    if (error instanceof AppError) {
      return error;
    }
    Logger.error(TAG, action + ': ' + JSON.stringify(error));
    return new AppError('DB', action);
  }
}
