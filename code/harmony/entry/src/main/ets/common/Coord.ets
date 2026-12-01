/**
 * WGS84 与 GCJ-02 互转。
 *
 * 业务几何（领地、轨迹）始终是 WGS84；华为地图在中国大陆按 GCJ-02 展示，
 * 因此只在绘制前转换（PRD 7.1）。不把 GCJ-02 写回领地库或本机缓存。
 */
export class Coord {
  private static readonly A: number = 6378245.0;
  private static readonly EE: number = 0.00669342162296594323;

  static outOfChina(lat: number, lng: number): boolean {
    return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  }

  /** WGS84 -> GCJ-02，返回 [lat, lng]。 */
  static wgs84ToGcj02(lat: number, lng: number): number[] {
    if (Coord.outOfChina(lat, lng)) {
      return [lat, lng];
    }
    const dLat = Coord.transformLat(lng - 105.0, lat - 35.0);
    const dLng = Coord.transformLng(lng - 105.0, lat - 35.0);
    const radLat = lat / 180.0 * Math.PI;
    let magic = Math.sin(radLat);
    magic = 1 - Coord.EE * magic * magic;
    const sqrtMagic = Math.sqrt(magic);
    const newLat = lat + (dLat * 180.0) / ((Coord.A * (1 - Coord.EE)) / (magic * sqrtMagic) * Math.PI);
    const newLng = lng + (dLng * 180.0) / (Coord.A / sqrtMagic * Math.cos(radLat) * Math.PI);
    return [newLat, newLng];
  }

  /** GCJ-02 -> WGS84，返回 [lat, lng]。只需短距离精度时用一次近似即可。 */
  static gcj02ToWgs84(lat: number, lng: number): number[] {
    if (Coord.outOfChina(lat, lng)) {
      return [lat, lng];
    }
    const forward = Coord.wgs84ToGcj02(lat, lng);
    return [lat * 2 - forward[0], lng * 2 - forward[1]];
  }

  private static transformLat(x: number, y: number): number {
    let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
    ret += (20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin(y / 3.0 * Math.PI)) * 2.0 / 3.0;
    ret += (160.0 * Math.sin(y / 12.0 * Math.PI) + 320 * Math.sin(y * Math.PI / 30.0)) * 2.0 / 3.0;
    return ret;
  }

  private static transformLng(x: number, y: number): number {
    let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
    ret += (20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin(x / 3.0 * Math.PI)) * 2.0 / 3.0;
    ret += (150.0 * Math.sin(x / 12.0 * Math.PI) + 300.0 * Math.sin(x / 30.0 * Math.PI)) * 2.0 / 3.0;
    return ret;
  }
}
