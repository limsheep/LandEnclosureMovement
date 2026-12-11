import assert from 'node:assert/strict';
import {
  normalizeBattle,
  pickOuterRing,
  ringToSvg,
  computePerimeterM,
  formatHeldDays,
  hashSerial
} from '../src/battle-model.js';
import { getMockBattle } from '../src/mock-battle.js';

// mock 的 acquiredAt 是相对「今天」生成的，所以 now 也由同一份数据推导：
// 断言与运行日期无关，也不会随 mock 的 daysAgo(37) 漂移。
const mockBattle = getMockBattle('T-0042-7A');
const mockAcquiredMs = Date.parse(mockBattle.acquiredAt);
const now = new Date(mockAcquiredMs + 37 * 86_400_000 + 3_600_000);

// 1. 归一化：只取外环、面积不重算、编号可复现
const battle = normalizeBattle(mockBattle, now);
assert.equal(battle.name, '徐汇滨江');
assert.equal(battle.areaKm2, '0.42');
assert.equal(battle.areaExact, '420,000');
assert.equal(battle.serial, '042');
assert.equal(battle.code, 'T-0042-7A');
assert.equal(battle.ghost, '42');
assert.equal(battle.heldDays, 37, '成为主人 37 天零 1 小时 → 持有 37 天');
assert.equal(battle.hasRing, true);
assert.equal(battle.ring.length, 8);
assert.ok(battle.perimeterM > 1000);
assert.match(battle.coordinateText, /° N \/ .*° E/);

// 1b. 持有天数只由入参决定：固定一对入参 → 固定结果，跟今天是哪天无关
assert.equal(formatHeldDays('2026-11-01T01:41:00Z', new Date('2026-12-08T01:41:00Z')), 37);
assert.equal(formatHeldDays('2026-12-08T01:41:00Z', new Date('2026-12-08T01:41:00Z')), 0);
assert.equal(formatHeldDays('2026-12-09T00:00:00Z', new Date('2026-12-08T01:41:00Z')), 0, '未来时间不为负');
assert.equal(formatHeldDays('not-a-date', now), 0);

// 2. MultiPolygon 取面积最大的外环，且不把洞当外环
const multi = {
  type: 'MultiPolygon',
  coordinates: [
    [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
    [[[10, 10], [12, 10], [12, 12], [10, 12], [10, 10]]]
  ]
};
const outer = pickOuterRing(multi);
assert.equal(outer.length, 4);
assert.deepEqual(outer[0], [10, 10]);

// 3. 投影：输出闭合 path、中心点与 3 个界址点
const projected = ringToSvg(battle.ring, 320, 142, 18);
assert.match(projected.d, /^M/);
assert.match(projected.d, /Z$/);
assert.equal(projected.points.length, 8);
assert.equal(projected.dots.length, 3);
assert.ok(projected.center.x > 0 && projected.center.x < 320);

// 4. 周长单调：多点闭合环应大于单边
assert.ok(computePerimeterM(battle.ring) > computePerimeterM(battle.ring.slice(0, 3)));

// 5. 同一 territoryId 的编号稳定
assert.equal(hashSerial('T-0042-7A'), hashSerial('T-0042-7A'));
assert.notEqual(hashSerial('T-0042-7A'), hashSerial('T-0043-7A'));

console.log('battle-model: 5 groups passed');
