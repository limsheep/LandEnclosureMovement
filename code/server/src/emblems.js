/** 12 款领地徽记，只能靠固定印章数量解锁。 */
export const EMBLEMS = [
  { id: 'mountain', name: '山', threshold: 0 },
  { id: 'water', name: '水', threshold: 1 },
  { id: 'star', name: '星', threshold: 2 },
  { id: 'wind', name: '风', threshold: 3 },
  { id: 'fire', name: '火', threshold: 4 },
  { id: 'earth', name: '土', threshold: 5 },
  { id: 'moon', name: '月', threshold: 6 },
  { id: 'sun', name: '日', threshold: 7 },
  { id: 'forest', name: '林', threshold: 8 },
  { id: 'stone', name: '石', threshold: 9 },
  { id: 'cloud', name: '云', threshold: 10 },
  { id: 'seal', name: '印', threshold: 12 }
];

export function emblemById(id) {
  return EMBLEMS.find((emblem) => emblem.id === id) ?? null;
}
