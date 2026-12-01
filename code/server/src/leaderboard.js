/**
 * PRD 7.6 排行榜。
 *
 * 按当前领地面积排序，不按历史累计获得。城市取用户在该运动层当前面积最大
 * 的一块领地的几何中心，再用内置城市中心表判最近地级市（v1 近似）。
 * 前 100 名 + 本人名次；城市榜里本人不在该城市时 me=null。
 */

import { cityForGeometry } from './city.js';
import { publicUser, round } from './store.js';

export function cityForUserSport(store, userId, sport) {
  const territories = store.territoriesForUser(userId, sport);
  if (territories.length === 0) {
    return null;
  }
  let largest = territories[0];
  for (const territory of territories) {
    if (territory.areaM2 > largest.areaM2) {
      largest = territory;
    }
  }
  return cityForGeometry(largest.geometry);
}

export function cityForUser(store, userId) {
  const territories = store.territoriesForUser(userId);
  if (territories.length === 0) {
    return null;
  }
  let largest = territories[0];
  for (const territory of territories) {
    if (territory.areaM2 > largest.areaM2) {
      largest = territory;
    }
  }
  return cityForGeometry(largest.geometry);
}

export function buildLeaderboard(store, { sport, scope, city = null, currentUser }) {
  const filterCity = scope === 'city' ? (city || cityForUserSport(store, currentUser.id, sport)) : null;

  const rows = [];
  for (const user of store.listUsers()) {
    const territories = store.territoriesForUser(user.id, sport);
    if (territories.length === 0) {
      continue;
    }
    const areaM2 = territories.reduce((sum, territory) => sum + territory.areaM2, 0);
    if (areaM2 <= 0) {
      continue;
    }
    let rowCity = null;
    if (scope === 'city') {
      // 当前用户没有领地、也没传 city 时，城市未知，城市榜应为空；
      // 不能退化成把全国所有人都列出来。
      if (filterCity === null) {
        continue;
      }
      let largest = territories[0];
      for (const territory of territories) {
        if (territory.areaM2 > largest.areaM2) {
          largest = territory;
        }
      }
      rowCity = cityForGeometry(largest.geometry);
      if (rowCity !== filterCity) {
        continue;
      }
    }
    rows.push({ user, areaM2, city: rowCity });
  }

  rows.sort((a, b) => {
    if (b.areaM2 !== a.areaM2) {
      return b.areaM2 - a.areaM2;
    }
    const createdCompare = String(a.user.createdAt).localeCompare(String(b.user.createdAt));
    if (createdCompare !== 0) {
      return createdCompare;
    }
    return String(a.user.id).localeCompare(String(b.user.id));
  });

  const ranked = rows.map((row, index) => ({
    rank: index + 1,
    user: publicUser(row.user),
    areaM2: round(row.areaM2)
  }));

  const entries = ranked.slice(0, 100);
  const me = ranked.find((entry) => entry.user.id === currentUser.id) ?? null;

  return {
    sport,
    scope,
    city: filterCity,
    entries,
    me
  };
}
