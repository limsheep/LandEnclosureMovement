import { bboxOfGeometry, haversine } from './geo.js';
import { publicUser } from './store.js';

/** 5 km 内面积前 3 的其他领地主人；只用公开领地，不读实时定位。 */
export function buildOpponents(store, currentUser, sport, bbox) {
  const centerLat = (bbox[1] + bbox[3]) / 2;
  const centerLng = (bbox[0] + bbox[2]) / 2;
  const group = new Map();
  for (const territory of store.territoriesForSport(sport)) {
    if (territory.userId === currentUser.id) {
      continue;
    }
    const box = bboxOfGeometry(territory.geometry);
    const lat = (box[1] + box[3]) / 2;
    const lng = (box[0] + box[2]) / 2;
    if (haversine(centerLat, centerLng, lat, lng) > 5000) {
      continue;
    }
    let item = group.get(territory.userId);
    if (!item) {
      item = {
        userId: territory.userId,
        areaM2: 0,
        territoryCount: 0,
        updatedAt: territory.updatedAt,
        bbox: box
      };
      group.set(territory.userId, item);
    }
    item.areaM2 += territory.areaM2;
    item.territoryCount += 1;
    if (territory.updatedAt > item.updatedAt) {
      item.updatedAt = territory.updatedAt;
      item.bbox = box;
    }
  }
  const myArea = store.layerArea(currentUser.id, sport);
  const opponents = [...group.values()]
    .sort((a, b) => b.areaM2 - a.areaM2)
    .slice(0, 3)
    .map((item) => ({
      user: publicUser(store.getUser(item.userId)),
      areaM2: item.areaM2,
      territoryCount: item.territoryCount,
      updatedAt: item.updatedAt,
      bbox: item.bbox,
      diffM2: item.areaM2 - myArea
    }));
  return {
    center: { lat: centerLat, lng: centerLng },
    radiusM: 5000,
    myAreaM2: myArea,
    opponents
  };
}
