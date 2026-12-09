import assert from 'node:assert/strict';
import {
  normalizeBattle,
  pickOuterRing,
  ringToSvg,
  computePerimeterM,
  hashSerial
} from '../src/battle-model.js';
import { getMockBattle } from '../src/mock-battle.js';

const now = new Date('2026-12-08T01:41:00Z');

// 1. 归一化：只取外环、面积不重算、编号可复现
const battle = normalizeBattle(getMockBattle('T-0042-7A'), now);
assert.equal(battle.name, '徐汇滨江');
assert.equal(battle.areaKm2, '0.42');
assert.equal(battle.areaExact, '420,000');
assert.equal(battle.serial, '042');
assert.equal(battle.code, 'T-0042-7A');
assert.equal(battle.ghost, '42');
assert.ok(battle.heldDays >= 36);
assert.equal(battle.hasRing, true);
assert.equal(battle.ring.length, 8);
assert.ok(battle.perimeterM > 1000);
assert.match(battle.coordinateText, /° N \/ .*° E/);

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
