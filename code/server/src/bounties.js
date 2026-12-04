/** PRD 8.9 每日悬赏：每个运动层 3 个，按当日行为进度计算。 */
const TARGETS = {
  run: { distance: 2000, land: 2000 },
  ride: { distance: 5000, land: 8000 },
  walk: { distance: 1000, land: 1500 }
};

function dayKeyOf(iso) {
  const time = Date.parse(iso ?? '');
  if (!Number.isFinite(time)) {
    return '';
  }
  const local = new Date(time + 8 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 10);
}

export function buildBounties(store, userId, sport, dayKey) {
  const targets = TARGETS[sport] ?? TARGETS.run;
  const sessions = store.listSessionsForUser(userId, 500).filter((session) =>
    session.sport === sport && dayKeyOf(session.startedAt) === dayKey);
  const finished = sessions.filter((session) => session.status === 'finished');
  const distance = finished.reduce((sum, session) => sum + (session.distanceM ?? 0), 0);
  const grantedArea = finished.reduce((sum, session) => sum + (session.grantedAreaM2 ?? 0), 0);
  const defs = [
    {
      id: 'move',
      title: '出门动一次',
      description: '完成一次' + (sport === 'ride' ? '骑行' : sport === 'walk' ? '步行' : '跑步'),
      progress: finished.length,
      target: 1,
      points: 20
    },
    {
      id: 'distance',
      title: '走出距离',
      description: '当日累计距离达到 ' + (targets.distance / 1000).toFixed(1) + ' km',
      progress: Math.round(distance),
      target: targets.distance,
      points: 20
    },
    {
      id: 'land',
      title: '圈下一块地',
      description: '当日圈地面积达到 ' + (targets.land / 1000).toFixed(1) + ' km²',
      progress: Math.round(grantedArea),
      target: targets.land,
      points: 20
    }
  ];
  return defs.map((item) => ({
    ...item,
    completed: item.progress >= item.target
  }));
}
