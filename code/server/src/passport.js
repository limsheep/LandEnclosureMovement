/**
 * PRD 2.0 印章/护照的 16 枚固定印章。
 * 当前版本先用已有行为数据推导；城市印章、赛季/悬赏/夺回类印章待对应系统上线。
 */

import { EMBLEMS } from './emblems.js';

function parseTime(value) {
  const time = Date.parse(value ?? '');
  return Number.isFinite(time) ? time : null;
}

function hourOf(value) {
  const time = parseTime(value);
  if (time === null) {
    return -1;
  }
  return new Date(time).getHours();
}

function sumDistance(sessions, sport) {
  return sessions
    .filter((session) => session.sport === sport)
    .reduce((sum, session) => sum + (session.distanceM ?? 0), 0);
}

export const STAMP_DEFINITIONS = [
  { id: 'first_step', name: '第一步', description: '完成第一次运动' },
  { id: 'first_grant', name: '首印', description: '第一次成功圈地' },
  { id: 'first_territory', name: '有地的人', description: '拥有第一块领地' },
  { id: 'five_sessions', name: '常客', description: '完成 5 次运动' },
  { id: 'three_territories', name: '三块版图', description: '同时拥有 3 块领地' },
  { id: 'area_100k', name: '十分之一', description: '领地总面积达到 0.1 km²' },
  { id: 'run_10k', name: '十公里', description: '跑步累计 10 km' },
  { id: 'ride_30k', name: '三十公里', description: '骑行累计 30 km' },
  { id: 'walk_10k', name: '走遍街区', description: '步行累计 10 km' },
  { id: 'renamed', name: '命名者', description: '给领地起过一次名字' },
  { id: 'whole_received', name: '整块接收', description: '整块接收过一块领地' },
  { id: 'chronicle_3', name: '有故事的地', description: '编年史累计 3 条事件' },
  { id: 'merged', name: '连成一片', description: '合并过一次自己的领地' },
  { id: 'dawn', name: '清晨制图', description: '在 05:00–07:00 完成一次运动' },
  { id: 'night', name: '夜色制图', description: '在 21:00–24:00 完成一次运动' },
  { id: 'long_session', name: '长线', description: '单次运动达到 1 小时' }
];

export function buildPassportFromData({ sessions, territories }) {
  const granted = sessions.filter((session) => session.result === 'granted');
  const totalArea = territories.reduce((sum, territory) => sum + (territory.areaM2 ?? 0), 0);
  const lineageEvents = territories.reduce(
    (sum, territory) => sum + (Array.isArray(territory.lineageEvents) ? territory.lineageEvents.length : 0),
    0
  );
  const renamed = territories.some((territory) =>
    Array.isArray(territory.lineageEvents) &&
    territory.lineageEvents.some((event) => event.type === 'renamed'));
  const wholeReceived = territories.some((territory) =>
    Array.isArray(territory.lineageEvents) &&
    territory.lineageEvents.some((event) => event.type === 'transferred'));
  const merged = territories.some((territory) => (territory.revision ?? 1) > 1);
  const dawn = sessions.some((session) => {
    const hour = hourOf(session.startedAt);
    return hour >= 5 && hour < 7;
  });
  const night = sessions.some((session) => {
    const hour = hourOf(session.startedAt);
    return hour >= 21 && hour < 24;
  });
  const longSession = sessions.some((session) => (session.durationS ?? 0) >= 3600);

  const earned = {
    first_step: sessions.length >= 1,
    first_grant: granted.length >= 1,
    first_territory: territories.length >= 1,
    five_sessions: sessions.length >= 5,
    three_territories: territories.length >= 3,
    area_100k: totalArea >= 100000,
    run_10k: sumDistance(sessions, 'run') >= 10000,
    ride_30k: sumDistance(sessions, 'ride') >= 30000,
    walk_10k: sumDistance(sessions, 'walk') >= 10000,
    renamed,
    whole_received: wholeReceived,
    chronicle_3: lineageEvents >= 3,
    merged,
    dawn,
    night,
    long_session: longSession
  };

  const stamps = STAMP_DEFINITIONS.map((definition) => ({
    ...definition,
    earned: earned[definition.id] === true
  }));
  const count = stamps.filter((stamp) => stamp.earned).length;
  let title = '见习制图师';
  if (count >= 14) {
    title = '总制图师';
  } else if (count >= 10) {
    title = '高级制图师';
  } else if (count >= 6) {
    title = '制图师';
  } else if (count >= 3) {
    title = '见习制图师';
  }
  return {
    title,
    earnedCount: count,
    total: stamps.length,
    stamps,
    emblems: EMBLEMS.map((emblem) => ({
      ...emblem,
      unlocked: count >= emblem.threshold
    }))
  };
}

export function buildPassport(store, userId) {
  const sessions = store.listSessionsForUser(userId, 500)
    .filter((session) => session.status === 'finished');
  const territories = store.territoriesForUser(userId);
  return buildPassportFromData({ sessions, territories });
}
