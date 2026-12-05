import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCityWeekly } from '../src/city-weekly.js';

const WINDOW = {
  weekId: '2026-12-01',
  startAt: '2026-11-30T16:00:00.000Z',
  endAt: '2026-12-07T16:00:00.000Z'
};

/** 杭州附近的小 bbox。 */
const HZ_BBOX = [120.14, 30.27, 120.16, 30.29];
/** 东莞附近的小 bbox。 */
const DG_BBOX = [113.74, 22.99, 113.76, 23.03];

test('城市周报按城市汇总本周 gained/lost 与会话数', () => {
  const weekly = buildCityWeekly({
    changes: [
      { id: 'c1', type: 'gained', areaM2: 1200, bbox: HZ_BBOX, at: '2026-12-01T02:00:00.000Z' },
      { id: 'c2', type: 'gained', areaM2: 800, bbox: HZ_BBOX, at: '2026-12-02T02:00:00.000Z' },
      { id: 'c3', type: 'lost', areaM2: 500, bbox: HZ_BBOX, at: '2026-12-03T02:00:00.000Z' },
      { id: 'c4', type: 'gained', areaM2: 3000, bbox: DG_BBOX, at: '2026-12-04T02:00:00.000Z' },
      // 窗口外，不计入
      { id: 'c5', type: 'gained', areaM2: 9999, bbox: HZ_BBOX, at: '2026-11-20T02:00:00.000Z' }
    ],
    sessions: [
      { status: 'finished', endedAt: '2026-12-01T03:00:00.000Z', points: [{ lat: 30.28, lng: 120.15 }] },
      { status: 'finished', endedAt: '2026-12-02T03:00:00.000Z', points: [{ lat: 30.28, lng: 120.15 }] },
      { status: 'finished', endedAt: '2026-12-04T03:00:00.000Z', points: [{ lat: 23.02, lng: 113.75 }] },
      { status: 'active', endedAt: null, points: [{ lat: 30.28, lng: 120.15 }] }
    ]
  }, WINDOW);

  assert.equal(weekly.weekId, '2026-12-01');
  assert.equal(weekly.cities.length, 2);
  const dg = weekly.cities.find((row) => row.city === '东莞');
  const hz = weekly.cities.find((row) => row.city === '杭州');
  assert.equal(dg.gainedM2, 3000);
  assert.equal(dg.netM2, 3000);
  assert.equal(hz.gainedM2, 2000);
  assert.equal(hz.lostM2, 500);
  assert.equal(hz.netM2, 1500);
  assert.equal(hz.sessionCount, 2);
  assert.equal(dg.sessionCount, 1);
  assert.equal(weekly.netM2, 4500);
  assert.equal(weekly.sessionCount, 3);
});

test('本周没有变化时返回空列表而不是报错', () => {
  const weekly = buildCityWeekly({ changes: [], sessions: [] }, WINDOW);
  assert.deepEqual(weekly.cities, []);
  assert.equal(weekly.netM2, 0);
  assert.equal(weekly.sessionCount, 0);
});
