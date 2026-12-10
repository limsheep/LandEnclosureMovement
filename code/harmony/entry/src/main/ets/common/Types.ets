/**
 * 圈地运动 · 数据模型
 * 与服务端 /v1 契约对应，字段名见 /code/API.md。
 */

/** 运动层。三层完全隔离，互不聚合。 */
export enum Sport {
  Run = 'run',
  Ride = 'ride',
  Walk = 'walk'
}

export const ALL_SPORTS: Sport[] = [Sport.Run, Sport.Ride, Sport.Walk];

/** 领地结算结果。offline 仅存在于本机。 */
export enum TerritoryResult {
  Pending = 'pending',
  Granted = 'granted',
  Open = 'open',
  TooShort = 'too_short',
  Speed = 'speed',
  TooBig = 'too_big',
  TooSmall = 'too_small',
  Rejected = 'rejected',
  Offline = 'offline'
}

export class User {
  id: string = '';
  nickname: string = '';
  shortCode: string = '';
  avatarUrl: string | null = null;
  createdAt: string = '';
}

export class LayerSummary {
  sport: Sport = Sport.Run;
  areaM2: number = 0;
  territoryCount: number = 0;
  gainedTotalM2: number = 0;
  lostTotalM2: number = 0;
  sessionCount: number = 0;
  closedCount: number = 0;
  distanceM: number = 0;
  durationS: number = 0;
}

export class LayerSet {
  run: LayerSummary = new LayerSummary();
  ride: LayerSummary = new LayerSummary();
  walk: LayerSummary = new LayerSummary();
}

export class MeResponse {
  user: User = new User();
  layers: LayerSet = new LayerSet();
  city: string | null = null;
}

/** 运动中的轨迹点。 */
export class TrackPoint {
  seq: number = 0;
  lat: number = 0;
  lng: number = 0;
  altitude: number | null = null;
  accuracy: number = 0;
  speed: number = 0;
  /** 采样时间，毫秒时间戳（客户端内部使用）。 */
  ts: number = 0;
  /** 所属连续段。暂停、丢星、跳点后段号 +1。 */
  segment: number = 0;
}

/** GeoJSON 统一按 MultiPolygon 传输：coordinates[多边形][环][点][经度, 纬度]。 */
export class Geometry {
  type: string = 'MultiPolygon';
  coordinates: number[][][][] = [];
}

export class TerritoryLineageEvent {
  at: string = '';
  type: string = '';
  from: string = '';
  to: string = '';
  territoryId: string = '';
  lineageId: string = '';
  userId: string = '';
  areaM2: number = 0;
  /** 服务端按 userId 回填的昵称：创建者 / 改名者 / 换徽记者 / 被并入领地的旧主人。 */
  nickname: string = '';
  /** 整块划转的前后主人昵称。 */
  fromNickname: string = '';
  toNickname: string = '';
}

export class Territory {
  id: string = '';
  lineageId: string = '';
  name: string = '';
  emblem: string = '';
  renamedAt: string | null = null;
  revision: number = 1;
  lineageEvents: TerritoryLineageEvent[] = [];
  sport: Sport = Sport.Run;
  owner: User = new User();
  areaM2: number = 0;
  geometry: Geometry = new Geometry();
  acquiredAt: string = '';
  updatedAt: string = '';
}

export class SessionSummary {
  id: string = '';
  sport: Sport = Sport.Run;
  status: string = 'active';
  startedAt: string = '';
  endedAt: string | null = null;
  distanceM: number = 0;
  durationS: number = 0;
  movingDurationS: number = 0;
  avgPaceSecPerKm: number | null = null;
  avgSpeedKmh: number | null = null;
  result: TerritoryResult = TerritoryResult.Pending;
  netGainM2: number = 0;
  gainedFromOthersM2: number = 0;
  grantedAreaM2: number = 0;
  reason: string | null = null;
  /** 这块记录圈出的领地 id，结算时写下；记录详情据此直接打开战报卡。 */
  territoryId: string | null = null;
  /** 列表缩略图用的轨迹预览（[[lng,lat]…]，最多 28 点）。仅 /sessions 列表下发。 */
  preview: number[][] = [];
  /** 仅本机：已结束但还没拿到服务端结果。 */
  pendingSync: boolean = false;
}

export class FinishResponse {
  session: SessionSummary = new SessionSummary();
  result: TerritoryResult = TerritoryResult.Pending;
  grantedAreaM2: number = 0;
  netGainM2: number = 0;
  gainedFromOthersM2: number = 0;
  transferredWholeCount: number = 0;
  layerTotalM2: number = 0;
  /** 本次落印影响到的领地数（合并掉的自己的 + 被覆盖/缩小的他人）。 */
  affectedTerritoryCount: number = 0;
  /** 结算后的赛季分与名次。 */
  seasonPoints: number = 0;
  seasonRank: number = 0;
  geometry: Geometry | null = null;
  reason: string | null = null;
}

export class LedgerEntry {
  id: string = '';
  sport: Sport = Sport.Run;
  event: string = '';
  areaM2: number = 0;
  counterPartyNickname: string | null = null;
  sessionId: string | null = null;
  occurredAt: string = '';
}

export class NotificationItem {
  id: string = '';
  sport: Sport = Sport.Run;
  event: string = '';
  areaM2: number = 0;
  counterPartyNickname: string = '';
  territoryId: string | null = null;
  bbox: number[] | null = null;
  read: boolean = false;
  occurredAt: string = '';
}

export class LeaderboardEntry {
  rank: number = 0;
  user: User = new User();
  areaM2: number = 0;
}

export class LeaderboardResponse {
  sport: Sport = Sport.Run;
  scope: string = 'city';
  city: string | null = null;
  entries: LeaderboardEntry[] = [];
  me: LeaderboardEntry | null = null;
}

export class TerritoryListResponse {
  territories: Territory[] = [];
  truncated: boolean = false;
}

export class ErrorBody {
  code: string = '';
  message: string = '';
}

export class ApiErrorBody {
  error: ErrorBody = new ErrorBody();
}

export function isSport(value: string): boolean {
  return value === 'run' || value === 'ride' || value === 'walk';
}

export function parseSport(value: string): Sport {
  if (value === 'ride') {
    return Sport.Ride;
  }
  if (value === 'walk') {
    return Sport.Walk;
  }
  return Sport.Run;
}

export function parseResult(value: string): TerritoryResult {
  switch (value) {
    case 'granted':
      return TerritoryResult.Granted;
    case 'open':
      return TerritoryResult.Open;
    case 'too_short':
      return TerritoryResult.TooShort;
    case 'speed':
      return TerritoryResult.Speed;
    case 'too_big':
      return TerritoryResult.TooBig;
    case 'too_small':
      return TerritoryResult.TooSmall;
    case 'rejected':
      return TerritoryResult.Rejected;
    case 'offline':
      return TerritoryResult.Offline;
    default:
      return TerritoryResult.Pending;
  }
}

export function emptyLayerSet(): LayerSet {
  const set = new LayerSet();
  set.run = emptyLayer(Sport.Run);
  set.ride = emptyLayer(Sport.Ride);
  set.walk = emptyLayer(Sport.Walk);
  return set;
}

export function emptyLayer(sport: Sport): LayerSummary {
  const layer = new LayerSummary();
  layer.sport = sport;
  return layer;
}

export function layerOf(set: LayerSet, sport: Sport): LayerSummary {
  if (sport === Sport.Ride) {
    return set.ride;
  }
  if (sport === Sport.Walk) {
    return set.walk;
  }
  return set.run;
}

/** 城市印章：一个城市一枚。 */
export class CityStamp {
  city: string = '';
  areaM2: number = 0;
  territoryCount: number = 0;
  firstAt: string | null = null;
}

export class CityStampsResponse {
  cities: CityStamp[] = [];
  total: number = 0;
  areaM2: number = 0;
}
/** 城市周报：本周某个城市的领地变化。 */
export class CityWeeklyRow {
  city: string = '';
  gainedM2: number = 0;
  lostM2: number = 0;
  netM2: number = 0;
  changeCount: number = 0;
  sessionCount: number = 0;
}

export class CityWeeklyResponse {
  weekId: string = '';
  startAt: string = '';
  endAt: string = '';
  cities: CityWeeklyRow[] = [];
  netM2: number = 0;
  sessionCount: number = 0;
}