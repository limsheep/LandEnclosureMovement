/**
 * 城市归属（v1 近似）。
 *
 * PRD 7.6 要求“城市取用户当前面积最大的一块领地的几何中心所在地级市”。
 * v1 没有逆地理编码服务，也没有 PostgreSQL/PostGIS，因此用内置的中国主要
 * 城市中心点做最近城市判定。它只能区分地级市级别，不能区分区县、街道；
 * 边界附近或远郊可能归到相邻城市。生产环境应改为 PostGIS 行政区面查询。
 */

import { haversine, geometryCentroid } from './geo.js';

/** 约 44 个中国主要城市中心（WGS84）。 */
export const CITIES = Object.freeze([
  { name: '北京', lng: 116.4074, lat: 39.9042 },
  { name: '上海', lng: 121.4737, lat: 31.2304 },
  { name: '广州', lng: 113.2644, lat: 23.1291 },
  { name: '深圳', lng: 114.0579, lat: 22.5431 },
  { name: '杭州', lng: 120.1551, lat: 30.2741 },
  { name: '南京', lng: 118.7969, lat: 32.0603 },
  { name: '苏州', lng: 120.5853, lat: 31.2989 },
  { name: '天津', lng: 117.2008, lat: 39.0842 },
  { name: '重庆', lng: 106.5516, lat: 29.5630 },
  { name: '成都', lng: 104.0665, lat: 30.5728 },
  { name: '武汉', lng: 114.3054, lat: 30.5931 },
  { name: '西安', lng: 108.9402, lat: 34.3416 },
  { name: '长沙', lng: 112.9388, lat: 28.2282 },
  { name: '郑州', lng: 113.6254, lat: 34.7466 },
  { name: '青岛', lng: 120.3826, lat: 36.0671 },
  { name: '济南', lng: 117.1201, lat: 36.6512 },
  { name: '沈阳', lng: 123.4315, lat: 41.8057 },
  { name: '大连', lng: 121.6147, lat: 38.9140 },
  { name: '哈尔滨', lng: 126.5349, lat: 45.8038 },
  { name: '长春', lng: 125.3235, lat: 43.8171 },
  { name: '福州', lng: 119.2965, lat: 26.0745 },
  { name: '厦门', lng: 118.0894, lat: 24.4798 },
  { name: '南昌', lng: 115.8582, lat: 28.6820 },
  { name: '合肥', lng: 117.2272, lat: 31.8206 },
  { name: '昆明', lng: 102.8329, lat: 24.8801 },
  { name: '贵阳', lng: 106.6302, lat: 26.6470 },
  { name: '南宁', lng: 108.3665, lat: 22.8170 },
  { name: '海口', lng: 110.1983, lat: 20.0440 },
  { name: '石家庄', lng: 114.5149, lat: 38.0428 },
  { name: '太原', lng: 112.5489, lat: 37.8706 },
  { name: '呼和浩特', lng: 111.7492, lat: 40.8426 },
  { name: '兰州', lng: 103.8343, lat: 36.0611 },
  { name: '西宁', lng: 101.7782, lat: 36.6171 },
  { name: '银川', lng: 106.2309, lat: 38.4872 },
  { name: '乌鲁木齐', lng: 87.6168, lat: 43.8256 },
  { name: '拉萨', lng: 91.1409, lat: 29.6456 },
  { name: '无锡', lng: 120.3119, lat: 31.4912 },
  { name: '宁波', lng: 121.5440, lat: 29.8683 },
  { name: '佛山', lng: 113.1214, lat: 23.0215 },
  { name: '东莞', lng: 113.7518, lat: 23.0207 },
  { name: '珠海', lng: 113.5767, lat: 22.2707 },
  { name: '温州', lng: 120.6994, lat: 27.9949 },
  { name: '绍兴', lng: 120.5820, lat: 30.0000 },
  { name: '嘉兴', lng: 120.7555, lat: 30.7461 }
]);

export const DEFAULT_CITY_MATCH_RADIUS_M = 300000;

/**
 * 最近城市。超出 radius 时返回 null（例如坐标根本不在中国）。
 * 边界附近可能归到相邻城市，这是 v1 近似，README 已说明。
 */
export function nearestCity(lng, lat, radiusM = DEFAULT_CITY_MATCH_RADIUS_M) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return null;
  }
  let best = null;
  let bestDistance = Infinity;
  for (const city of CITIES) {
    const distance = haversine(lat, lng, city.lat, city.lng);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = city;
    }
  }
  if (best === null || bestDistance > radiusM) {
    return null;
  }
  return best.name;
}

/** 几何中心所在地级市。 */
export function cityForGeometry(geometry) {
  const center = geometryCentroid(geometry);
  return nearestCity(center.lng, center.lat);
}
