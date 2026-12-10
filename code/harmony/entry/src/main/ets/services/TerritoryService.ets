import { Geometry, Sport, Territory, TerritoryListResponse, User } from '../common/Types';
import { ApiClient } from './ApiClient';
import { AppStore } from './AppStore';
import { AuthService } from './AuthService';
import { LocalDb } from './LocalDb';
import { Copy } from '../common/Copy';
import { AppError, Logger } from '../utils/Logger';

const TAG: string = 'TerritoryService';

/** 兼容服务端返回的 Polygon。只在 normalizeGeometry 里解析。 */
class PolygonGeometry {
  type: string = 'Polygon';
  coordinates: number[][][] = [];
}

/**
 * 领地图层服务。
 *
 * 首帧先画本机缓存，再按视野请求服务端；请求失败时保留旧数据并抛
 * AppError('TERRITORIES_STALE')，页面据此提示“领地没有更新”。
 * 视野与运动层由页面决定，这里不做节流，只用自增序号丢弃过期响应。
 */
export class TerritoryService {
  private static instance: TerritoryService | null = null;

  private loadSeq: number = 0;

  static get(): TerritoryService {
    if (TerritoryService.instance === null) {
      TerritoryService.instance = new TerritoryService();
    }
    return TerritoryService.instance;
  }

  /** 首帧：解析该层缓存写入 AppStore。缓存损坏时静默跳过。 */
  async drawCached(sport: Sport): Promise<void> {
    const seq = this.loadSeq;
    try {
      const payload = await LocalDb.get().getTerritoryCache(sport);
      if (payload === null || payload.length === 0) {
        return;
      }
      const cached = JSON.parse(payload) as TerritoryListResponse;
      if (cached === null) {
        return;
      }
      if (seq !== this.loadSeq) {
        return;
      }
      // 结算补提交可能在用户看着别的运动层时调用本方法；不要用旧层的缓存
      // 覆盖当前地图。
      if (AppStore.get().selectedSport !== sport) {
        return;
      }
      const list: Territory[] = [];
      for (const territory of cached.territories) {
        this.hydrateTerritory(territory);
        territory.geometry = this.normalizeGeometry(territory.geometry);
        list.push(territory);
      }
      AppStore.get().setTerritories(list, cached.truncated);
    } catch (error) {
      Logger.warn(TAG, 'drawCached failed: ' + JSON.stringify(error));
    }
  }

  /** 按视野拉取该层领地。成功写 AppStore 与缓存；失败不清空旧数据。 */
  async load(sport: Sport, bbox: number[], zoom: number): Promise<void> {
    const seq = this.loadSeq + 1;
    this.loadSeq = seq;
    try {
      const response = await ApiClient.get().territories(sport, bbox, zoom);
      if (seq !== this.loadSeq) {
        Logger.info(TAG, 'drop stale territories response for ' + sport);
        return;
      }
      const list: Territory[] = [];
      for (const territory of response.territories) {
        this.hydrateTerritory(territory);
        territory.geometry = this.normalizeGeometry(territory.geometry);
        list.push(territory);
      }
      AppStore.get().setTerritories(list, response.truncated);
      if (seq !== this.loadSeq) {
        return;
      }
      try {
        await LocalDb.get().saveTerritoryCache(sport, JSON.stringify(response));
      } catch (cacheError) {
        Logger.warn(TAG, 'territory cache save failed: ' + JSON.stringify(cacheError));
      }
    } catch (error) {
      if (seq !== this.loadSeq) {
        return;
      }
      Logger.warn(TAG, 'load failed: ' + JSON.stringify(error));
      if (this.shouldKeepStale(error)) {
        const hasCache = await this.hasCache(sport);
        if (hasCache) {
          throw new AppError('TERRITORIES_STALE', Copy.networkError(), this.statusOf(error));
        }
      }
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  async detail(id: string): Promise<Territory> {
    try {
      const territory = await ApiClient.get().territory(id);
      this.hydrateTerritory(territory);
      territory.geometry = this.normalizeGeometry(territory.geometry);
      return territory;
    } catch (error) {
      if (error instanceof AppError) {
        if (error.status === 404 || error.code === 'NOT_FOUND') {
          throw new AppError('NOT_FOUND', Copy.territoryGone(), 404);
        }
        throw error;
      }
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  /** 放弃自己的领地：成功后该层缓存失效并刷新 /me。 */
  async rename(id: string, name: string): Promise<Territory> {
    try {
      return await ApiClient.get().renameTerritory(id, name);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  async setEmblem(id: string, emblem: string): Promise<Territory> {
    try {
      return await ApiClient.get().setTerritoryEmblem(id, emblem);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  async abandon(id: string): Promise<void> {
    try {
      const sport = await this.resolveSport(id);
      await ApiClient.get().abandonTerritory(id);
      try {
        await LocalDb.get().clearTerritoryCache(sport);
      } catch (cacheError) {
        Logger.warn(TAG, 'clear territory cache failed: ' + JSON.stringify(cacheError));
      }
      try {
        await AuthService.get().refreshMe();
      } catch (refreshError) {
        Logger.warn(TAG, 'refreshMe after abandon failed: ' + JSON.stringify(refreshError));
      }
    } catch (error) {
      if (error instanceof AppError) {
        if (error.status === 404 || error.code === 'NOT_FOUND') {
          throw new AppError('NOT_FOUND', Copy.territoryGone(), 404);
        }
        throw error;
      }
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  /** 结算或放弃后刷新三层摘要。 */
  async refreshMe(): Promise<void> {
    try {
      await AuthService.get().refreshMe();
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  private async resolveSport(id: string): Promise<Sport> {
    for (const territory of AppStore.get().territories) {
      if (territory.id === id) {
        return territory.sport;
      }
    }
    const territory = await ApiClient.get().territory(id);
    return territory.sport;
  }

  private async hasCache(sport: Sport): Promise<boolean> {
    try {
      const payload = await LocalDb.get().getTerritoryCache(sport);
      return payload !== null && payload.length > 0;
    } catch (error) {
      Logger.warn(TAG, 'read cache failed: ' + JSON.stringify(error));
      return false;
    }
  }

  private shouldKeepStale(error: Object): boolean {
    if (error instanceof AppError) {
      return error.status !== 401 && error.status !== 403;
    }
    return true;
  }

  private statusOf(error: Object): number {
    if (error instanceof AppError) {
      return error.status;
    }
    return 0;
  }

  /** 缓存/接口字段缺失时补齐，避免地图或领地卡片读 owner/lineageEvents 闪退。 */
  private hydrateTerritory(territory: Territory): void {
    if (territory.owner === null || territory.owner === undefined) {
      territory.owner = new User();
    }
    if (territory.lineageEvents === null || territory.lineageEvents === undefined) {
      territory.lineageEvents = [];
    }
    if (territory.name === null || territory.name === undefined) {
      territory.name = '';
    }
    if (territory.emblem === null || territory.emblem === undefined) {
      territory.emblem = '';
    }
  }

  /** 与 ApiClient 相同的兼容处理：Polygon 包一层转 MultiPolygon。 */
  private normalizeGeometry(raw: Geometry): Geometry {
    const geometry = new Geometry();
    geometry.type = 'MultiPolygon';
    if (raw === null || raw === undefined) {
      return geometry;
    }
    if (raw.type === 'Polygon') {
      const polygon = JSON.parse(JSON.stringify(raw)) as PolygonGeometry;
      if (polygon.coordinates.length > 0) {
        geometry.coordinates = [polygon.coordinates];
      }
      return geometry;
    }
    geometry.coordinates = raw.coordinates;
    return geometry;
  }
}
