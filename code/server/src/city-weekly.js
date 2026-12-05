/**
 * 城市周报：本周（周一起）每个城市的领地变化与会话数。
 * - 变化用 changes 的 bbox 中心点归城市（gained / lost）；
 * - 会话用轨迹最后一点归城市（跑/骑/走同表）；
 * 城市判定用 city.js 的最近城市表，和护照/我的页保持同一口径。
 */
import { nearestCity } from './city.js';

function cityOfBbox(bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4) {
    return null;
  }
  const lng = (bbox[0] + bbox[2]) / 2;
  const lat = (bbox[1] + bbox[3]) / 2;
  return nearestCity(lng, lat);
}

function cityOfSession(session) {
  const points = session.points;
  if (Array.isArray(points) && points.length > 0) {
    const last = points[points.length - 1];
    return nearestCity(last.lng, last.lat);
  }
  return null;
}

function blankRow(city) {
  return {
    city,
    gainedM2: 0,
    lostM2: 0,
    netM2: 0,
    changeCount: 0,
    sessionCount: 0
  };
}

export function buildCityWeekly({ changes = [], sessions = [] }, window) {
  const byCity = new Map();
  const rowOf = (city) => {
    let row = byCity.get(city);
    if (row === undefined) {
      row = blankRow(city);
      byCity.set(city, row);
    }
    return row;
  };
  const inWindow = (at) => at >= window.startAt && at < window.endAt;

  for (const change of changes) {
    if (!inWindow(change.at ?? '')) {
      continue;
    }
    const city = cityOfBbox(change.bbox);
    if (city === null) {
      continue;
    }
    const row = rowOf(city);
    const area = change.areaM2 ?? 0;
    if (change.type === 'gained') {
      row.gainedM2 += area;
    } else if (change.type === 'lost') {
      row.lostM2 += area;
    }
    row.netM2 = row.gainedM2 - row.lostM2;
    row.changeCount += 1;
  }

  for (const session of sessions) {
    if (session.status !== 'finished') {
      continue;
    }
    const at = session.endedAt ?? session.startedAt ?? '';
    if (!inWindow(at)) {
      continue;
    }
    const city = cityOfSession(session);
    if (city === null) {
      continue;
    }
    rowOf(city).sessionCount += 1;
  }

  const cities = Array.from(byCity.values())
    .sort((a, b) => Math.abs(b.netM2) - Math.abs(a.netM2) || b.gainedM2 - a.gainedM2);
  return {
    weekId: window.weekId,
    startAt: window.startAt,
    endAt: window.endAt,
    cities,
    netM2: cities.reduce((sum, row) => sum + row.netM2, 0),
    sessionCount: cities.reduce((sum, row) => sum + row.sessionCount, 0)
  };
}
