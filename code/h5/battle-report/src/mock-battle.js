/**
 * 本地预览数据。只用于 `?mock=1` 或没有原生 Bridge 的设计预览；
 * 生产必须走 `battle.get`，不能把这个数据当兜底。
 */

function daysAgo(days) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export function getMockBattle(territoryId = 'T-0042-7A') {
  return {
    id: territoryId,
    name: '徐汇滨江',
    emblem: '图',
    sport: 'run',
    owner: {
      nickname: '林',
      shortCode: '7A2F'
    },
    areaM2: 420000,
    revision: 12,
    acquiredAt: daysAgo(37),
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [121.4520, 31.1812],
        [121.4548, 31.1796],
        [121.4586, 31.1800],
        [121.4608, 31.1826],
        [121.4596, 31.1858],
        [121.4562, 31.1872],
        [121.4528, 31.1862],
        [121.4512, 31.1836],
        [121.4520, 31.1812]
      ]]
    },
    map: null
  };
}
