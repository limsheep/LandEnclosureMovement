/**
 * 城市印章：按「领地中心点所在城市」聚合用户当前持有的领地。
 * 一枚印章 = 一个城市，面积/块数/首次落印时间都可展示；不依赖 PG 区县面，
 * 用 city.js 的最近城市表，PG 可用时可另行用 ST_Contains 修正。
 */
import { cityForGeometry } from './city.js';

export function buildCityStamps(territories) {
  const byCity = new Map();
  for (const territory of territories) {
    const city = cityForGeometry(territory.geometry);
    if (city === null || city === undefined) {
      continue;
    }
    let entry = byCity.get(city);
    if (entry === undefined) {
      entry = { city, areaM2: 0, territoryCount: 0, firstAt: null };
      byCity.set(city, entry);
    }
    entry.areaM2 += territory.areaM2 ?? 0;
    entry.territoryCount += 1;
    const at = territory.acquiredAt ?? territory.updatedAt ?? null;
    if (at !== null && (entry.firstAt === null || at < entry.firstAt)) {
      entry.firstAt = at;
    }
  }
  const cities = Array.from(byCity.values())
    .sort((a, b) => b.areaM2 - a.areaM2);
  const areaM2 = cities.reduce((sum, item) => sum + item.areaM2, 0);
  return { cities, total: cities.length, areaM2 };
}
