import { Sport, TerritoryResult, TrackPoint } from '../common/Types';

/** 本机运动记录。一行一次运动，点列以 JSON 保存（见 CONTRACTS.md 第 5 节）。 */
export class LocalSession {
  id: string = '';
  serverId: string = '';
  userId: string = '';
  sport: Sport = Sport.Run;
  startedAtMs: number = 0;
  endedAtMs: number = 0;
  /** active | finished */
  status: string = 'active';
  distanceM: number = 0;
  durationS: number = 0;
  movingDurationS: number = 0;
  result: TerritoryResult = TerritoryResult.Pending;
  netGainM2: number = 0;
  gainedFromOthersM2: number = 0;
  grantedAreaM2: number = 0;
  layerTotalM2: number = 0;
  transferredWholeCount: number = 0;
  /** 本次落印影响到的领地数。 */
  affectedTerritoryCount: number = 0;
  /** 结算后的赛季分与名次。 */
  seasonPoints: number = 0;
  seasonRank: number = 0;
  reason: string = '';
  /** 圈出的领地 id（云端记录带回来），记录详情用它打开战报卡。 */
  territoryId: string = '';
  pendingSync: boolean = true;
  pointsJson: string = '[]';
  /**
   * 云端记录带回来的轨迹预览（[[lng,lat]…]）。
   * 换机后本机没有点列，列表缩略图靠它；本机记录为空。
   */
  previewJson: string = '[]';
  /** 已成功上传到服务端的连续点数。 */
  uploadedSeq: number = 0;
  finishPending: boolean = true;
  /** 本次发放的 G（MultiPolygon GeoJSON），记录详情画图用。 */
  geometryJson: string = '';
  updatedAtMs: number = 0;
}

/** 轨迹点列与 JSON 的互转。 */
export class SessionCodec {
  static encodePoints(points: TrackPoint[]): string {
    return JSON.stringify(points);
  }

  static decodePoints(json: string): TrackPoint[] {
    if (json.length === 0) {
      return [];
    }
    try {
      const list = JSON.parse(json) as TrackPoint[];
      return list === null ? [] : list;
    } catch (error) {
      return [];
    }
  }
}
