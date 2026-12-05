import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSnapshotFromRows } from '../src/pg-primary.js';
import { createStore } from '../src/store.js';

test('buildSnapshotFromRows 把 PG 行映射回 JSON 快照结构', () => {
  const at = new Date('2026-12-01T02:03:04.000Z');
  const snapshot = buildSnapshotFromRows({
    users: [{ id: 'u1', nickname: '阿松', short_code: 'ABC123', avatar_url: null, open_id: 'open-1', created_at: at }],
    tokens: [{ token: 't1', user_id: 'u1', created_at: at }],
    territories: [{
      id: 'ter1', lineage_id: 'ter1', user_id: 'u1', sport: 'run', name: '湖边',
      emblem: '', area_m2: 1234.5, geometry: { type: 'MultiPolygon', coordinates: [] },
      acquired_at: at, updated_at: at, revision: 3, lineage_events: [{ at: 'x', type: 'name' }]
    }],
    sessions: [{
      id: 's1', user_id: 'u1', sport: 'run', status: 'finished', started_at: at, ended_at: at,
      distance_m: 2000, duration_s: 600, moving_duration_s: 580, result: 'granted',
      net_gain_m2: 800, gained_from_others_m2: 0, granted_area_m2: 800, reason: null,
      points: [{ seq: 0, lat: 1, lng: 2 }], finish: { id: 's1' }, paused_at: null,
      pauses: [], created_at: at, paused_total_ms: 12000
    }],
    ledger: [{
      id: 'l1', user_id: 'u1', sport: 'run', event: 'grant', area_m2: 800,
      counter_party_user_id: null, counter_party_nickname: '对手', session_id: 's1', occurred_at: at
    }],
    notifications: [{
      id: 'n1', user_id: 'u1', sport: 'run', event: 'covered', area_m2: 12,
      counter_party_user_id: 'u2', territory_id: 'ter1', bbox: [1, 2, 3, 4],
      read: false, reclaimed: true, occurred_at: at
    }],
    feedback: [{
      id: 'f1', user_id: 'u1', nickname_snapshot: '阿松', type: 'issue', category: 'map',
      content: '地图白屏', contact: 'a@b.c', app_version: '1.20.15', version_code: 1020015,
      platform: 'HarmonyOS', device_model: 'MLN-AL00', os_version: '6.0', log_text: '[INFO]',
      status: 'new', reply: '', admin_note: '', history: [{ at: 'x', status: 'new' }],
      images: [{ name: 'f1-0.png', ext: 'png', size: 70 }],
      created_at: at, updated_at: at
    }],
    seasonScores: [{
      user_id: 'u1', sport: 'run', week_id: '2026-W49', points: 30, daily_points: 10,
      day_key: '2026-12-01', updated_at: at
    }],
    seasonRewardClaims: [{
      user_id: 'u1', sport: 'run', week_id: '2026-W49', threshold: 100, claimed_at: at
    }],
    bountyAwards: [{
      user_id: 'u1', sport: 'run', day_key: '2026-12-01', bounty_id: 'b1', awarded_at: at
    }],
    changes: [{
      id: 'c1', user_id: 'u1', sport: 'run', type: 'lost', area_m2: 500,
      bbox: [1, 2, 3, 4], at
    }]
  });

  assert.equal(snapshot.users.u1.shortCode, 'ABC123');
  assert.equal(snapshot.users.u1.openId, 'open-1');
  assert.equal(snapshot.users.u1.createdAt, '2026-12-01T02:03:04.000Z');
  assert.equal(snapshot.tokens.t1.userId, 'u1');
  assert.equal(snapshot.territories.ter1.areaM2, 1234.5);
  assert.equal(snapshot.territories.ter1.revision, 3);
  assert.deepEqual(snapshot.territories.ter1.lineageEvents, [{ at: 'x', type: 'name' }]);
  assert.equal(snapshot.sessions.s1.points.length, 1);
  assert.equal(snapshot.sessions.s1.netGainM2, 800);
  assert.equal(snapshot.sessions.s1.finish.id, 's1');
  assert.equal(snapshot.sessions.s1.pausedTotalMs, 12000);
  assert.equal(snapshot.sessions.s1.createdAt, '2026-12-01T02:03:04.000Z');
  assert.equal(snapshot.ledger[0].counterPartyNickname, '对手');
  assert.equal(snapshot.ledger[0].sessionId, 's1');
  assert.equal(snapshot.notifications[0].reclaimed, true);
  assert.equal(snapshot.notifications[0].bbox.length, 4);
  assert.equal(snapshot.feedback[0].nicknameSnapshot, '阿松');
  assert.equal(snapshot.feedback[0].versionCode, 1020015);
  assert.equal(snapshot.feedback[0].images[0].name, 'f1-0.png');
  assert.equal(snapshot.seasonScores[0].weekId, '2026-W49');
  assert.equal(snapshot.seasonRewardClaims[0].threshold, 100);
  assert.equal(snapshot.bountyAwards[0].bountyId, 'b1');
  assert.equal(snapshot.changes[0].type, 'lost');
});

test('未开 PG 主写时 store.ready() 直接可用，保存不依赖数据库', async () => {
  const store = createStore({ pgPrimary: false });
  await store.ready();
  const user = store.createUser({ nickname: '本地用户', openId: 'open-local' });
  await store.save();
  assert.equal(store.getUser(user.id).nickname, '本地用户');
});
