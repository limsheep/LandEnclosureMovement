/**
 * P0 双写镜像：JSON 快照仍是主存储；设置 PG_URL 后，每次 save 同步到 PostgreSQL/PostGIS。
 * 事务内对主要表做 upsert，并删除快照中已不存在的领地/会话/账本/通知/token；
 * 仍会遍历全量行，不是真正按脏数据增量，正式切换前要继续优化。
 */
import pg from 'pg';

const { Pool } = pg;
let pool = null;
let lastError = null;
let lastSnapshot = null;

function changed(previous) {
  return JSON.stringify(previous) !== JSON.stringify(this);
}

function byId(list, key = 'id') {
  return new Map((list ?? []).map((item) => [item[key], item]));
}

function changedRow(item, previous, key) {
  return JSON.stringify(item) !== JSON.stringify(previous?.[key]);
}

function changedInList(item, previousMap, key) {
  return JSON.stringify(item) !== JSON.stringify(previousMap?.get(key));
}

function enabled() {
  return typeof process.env.PG_URL === 'string' && process.env.PG_URL.length > 0;
}

function getPool() {
  if (!enabled()) {
    return null;
  }
  if (pool === null) {
    pool = new Pool({ connectionString: process.env.PG_URL, max: 4 });
  }
  return pool;
}

function valuesOf(object) {
  return Object.values(object ?? {});
}

export async function mirrorSnapshot(db) {
  const clientPool = getPool();
  if (clientPool === null) {
    return { enabled: false };
  }
  const client = await clientPool.connect();
  try {
    await client.query('BEGIN');
    const previous = lastSnapshot;
    const previousLedger = byId(previous?.ledger);
    const previousNotifications = byId(previous?.notifications);
    const previousFeedback = byId(previous?.feedback);
    const previousChanges = byId(previous?.changes);
    const previousScores = new Map((previous?.seasonScores ?? []).map((item) =>
      [`${item.userId}|${item.sport}|${item.weekId}`, item]));
    const previousClaims = new Map((previous?.seasonRewardClaims ?? []).map((item) =>
      [`${item.userId}|${item.sport}|${item.weekId}|${item.threshold}`, item]));
    // 只写“用户还在”的行：JSON 里可能残留已删账号的孤儿行，带外键的表会整笔事务失败。
    const knownUsers = new Set(Object.keys(db.users ?? {}));
    const previousBounties = new Map((previous?.bountyAwards ?? []).map((item) =>
      [`${item.userId}|${item.sport}|${item.dayKey}|${item.bountyId}`, item]));
    for (const user of valuesOf(db.users)) {
      if (!changedRow(user, previous?.users, user.id)) {
        continue;
      }
      await client.query(
        `INSERT INTO users (id, nickname, short_code, avatar_url, open_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO UPDATE SET nickname = EXCLUDED.nickname,
           short_code = EXCLUDED.short_code, avatar_url = EXCLUDED.avatar_url,
           open_id = EXCLUDED.open_id`,
        [user.id, user.nickname, user.shortCode, user.avatarUrl ?? null,
          user.openId ?? null, user.createdAt]
      );
    }
    for (const [token, meta] of Object.entries(db.tokens ?? {})) {
      if (!changedRow(meta, previous?.tokens, token)) {
        continue;
      }
      await client.query(
        `INSERT INTO tokens (token, user_id, created_at) VALUES ($1,$2,$3)
         ON CONFLICT (token) DO NOTHING`,
        [token, meta.userId, meta.createdAt]
      );
    }
    for (const territory of valuesOf(db.territories)) {
      if (!knownUsers.has(territory.userId)) {
        continue;
      }
      if (!changedRow(territory, previous?.territories, territory.id)) {
        continue;
      }
      await client.query(
        `INSERT INTO territories (id, lineage_id, user_id, sport, name, emblem, area_m2, geom,
          acquired_at, updated_at, revision, lineage_events)
         VALUES ($1,$2,$3,$4,$5,$6,$7,ST_GeomFromGeoJSON($8)::geography,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET lineage_id = EXCLUDED.lineage_id,
           user_id = EXCLUDED.user_id, sport = EXCLUDED.sport, name = EXCLUDED.name,
           emblem = EXCLUDED.emblem, area_m2 = EXCLUDED.area_m2, geom = EXCLUDED.geom,
           acquired_at = EXCLUDED.acquired_at, updated_at = EXCLUDED.updated_at,
           revision = EXCLUDED.revision, lineage_events = EXCLUDED.lineage_events`,
        [territory.id, territory.lineageId ?? territory.id, territory.userId, territory.sport,
          territory.name ?? '', territory.emblem ?? '', territory.areaM2 ?? 0,
          JSON.stringify(territory.geometry), territory.acquiredAt, territory.updatedAt,
          territory.revision ?? 1, JSON.stringify(territory.lineageEvents ?? [])]
      );
    }
    for (const session of valuesOf(db.sessions)) {
      if (!knownUsers.has(session.userId)) {
        continue;
      }
      if (!changedRow(session, previous?.sessions, session.id)) {
        continue;
      }
      await client.query(
        `INSERT INTO sessions (id, user_id, sport, status, started_at, ended_at, distance_m,
          duration_s, moving_duration_s, result, net_gain_m2, gained_from_others_m2,
          granted_area_m2, reason, points, finish, paused_at, pauses,
          created_at, paused_total_ms)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
         ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, ended_at = EXCLUDED.ended_at,
           distance_m = EXCLUDED.distance_m, duration_s = EXCLUDED.duration_s,
           moving_duration_s = EXCLUDED.moving_duration_s, result = EXCLUDED.result,
           net_gain_m2 = EXCLUDED.net_gain_m2,
           gained_from_others_m2 = EXCLUDED.gained_from_others_m2,
           granted_area_m2 = EXCLUDED.granted_area_m2, reason = EXCLUDED.reason,
           points = EXCLUDED.points, finish = EXCLUDED.finish,
           paused_at = EXCLUDED.paused_at, pauses = EXCLUDED.pauses,
           created_at = EXCLUDED.created_at,
           paused_total_ms = EXCLUDED.paused_total_ms`,
        [session.id, session.userId, session.sport, session.status, session.startedAt,
          session.endedAt ?? null, session.distanceM ?? 0, session.durationS ?? 0,
          session.movingDurationS ?? 0, session.result ?? null, session.netGainM2 ?? 0,
          session.gainedFromOthersM2 ?? 0, session.grantedAreaM2 ?? 0, session.reason ?? null,
          JSON.stringify(session.points ?? []), JSON.stringify(session.finish ?? null),
          session.pausedAt ?? null, JSON.stringify(session.pauses ?? []),
          session.createdAt ?? null, session.pausedTotalMs ?? 0]
      );
    }
    for (const item of db.ledger ?? []) {
      if (!knownUsers.has(item.userId)) {
        continue;
      }
      if (!changedInList(item, previousLedger, item.id)) {
        continue;
      }
      await client.query(
        `INSERT INTO ledger (id, user_id, sport, event, area_m2, counter_party_user_id,
           counter_party_nickname, session_id, occurred_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [item.id, item.userId, item.sport, item.event, item.areaM2 ?? 0,
          item.counterPartyUserId ?? null, item.counterPartyNickname ?? null,
          item.sessionId ?? null, item.occurredAt]
      );
    }
    for (const item of db.notifications ?? []) {
      if (!knownUsers.has(item.userId)) {
        continue;
      }
      if (!changedInList(item, previousNotifications, item.id)) {
        continue;
      }
      await client.query(
        `INSERT INTO notifications (id, user_id, sport, event, area_m2, counter_party_user_id,
          territory_id, bbox, geometry, read, reclaimed, occurred_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (id) DO UPDATE SET bbox = EXCLUDED.bbox, geometry = EXCLUDED.geometry,
           read = EXCLUDED.read, reclaimed = EXCLUDED.reclaimed, area_m2 = EXCLUDED.area_m2`,
        [item.id, item.userId, item.sport, item.event, item.areaM2 ?? 0,
          item.counterPartyUserId ?? null, item.territoryId ?? null,
          JSON.stringify(item.bbox ?? null), JSON.stringify(item.geometry ?? null),
          item.read === true, item.reclaimed === true, item.occurredAt]
      );
    }
    for (const item of db.feedback ?? []) {
      if (!changedInList(item, previousFeedback, item.id)) {
        continue;
      }
      await client.query(
        `INSERT INTO feedback (id, user_id, nickname_snapshot, type, category, content, contact,
           app_version, version_code, platform, device_model, os_version, log_text, status,
           reply, admin_note, history, images, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
         ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, reply = EXCLUDED.reply,
           admin_note = EXCLUDED.admin_note, history = EXCLUDED.history,
           images = EXCLUDED.images, updated_at = EXCLUDED.updated_at`,
        [item.id, item.userId, item.nicknameSnapshot, item.type, item.category, item.content,
          item.contact ?? null, item.appVersion ?? null, item.versionCode ?? 0,
          item.platform ?? null, item.deviceModel ?? null, item.osVersion ?? null,
          item.logText ?? null, item.status, item.reply ?? '', item.adminNote ?? '',
          JSON.stringify(item.history ?? []), JSON.stringify(item.images ?? []),
          item.createdAt, item.updatedAt]
      );
    }
    for (const item of db.seasonScores ?? []) {
      if (!knownUsers.has(item.userId)) {
        continue;
      }
      const key = `${item.userId}|${item.sport}|${item.weekId}`;
      if (!changedInList(item, previousScores, key)) {
        continue;
      }
      await client.query(
        `INSERT INTO season_scores (user_id, sport, week_id, points, daily_points, day_key, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (user_id, sport, week_id) DO UPDATE SET points = EXCLUDED.points,
           daily_points = EXCLUDED.daily_points, day_key = EXCLUDED.day_key,
           updated_at = EXCLUDED.updated_at`,
        [item.userId, item.sport, item.weekId, item.points ?? 0, item.dailyPoints ?? 0,
          item.dayKey, item.updatedAt]
      );
    }
    for (const item of db.seasonRewardClaims ?? []) {
      if (!knownUsers.has(item.userId)) {
        continue;
      }
      const key = `${item.userId}|${item.sport}|${item.weekId}|${item.threshold}`;
      if (!changedInList(item, previousClaims, key)) {
        continue;
      }
      await client.query(
        `INSERT INTO season_reward_claims (user_id, sport, week_id, threshold, claimed_at)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
        [item.userId, item.sport, item.weekId, item.threshold, item.claimedAt]
      );
    }
    for (const item of db.bountyAwards ?? []) {
      if (!knownUsers.has(item.userId)) {
        continue;
      }
      const key = `${item.userId}|${item.sport}|${item.dayKey}|${item.bountyId}`;
      if (!changedInList(item, previousBounties, key)) {
        continue;
      }
      await client.query(
        `INSERT INTO bounty_awards (user_id, sport, day_key, bounty_id, awarded_at)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
        [item.userId, item.sport, item.dayKey, item.bountyId, item.awardedAt]
      );
    }
    for (const item of db.changes ?? []) {
      if (!knownUsers.has(item.userId)) {
        continue;
      }
      if (!changedInList(item, previousChanges, item.id)) {
        continue;
      }
      await client.query(
        `INSERT INTO changes (id, user_id, sport, type, area_m2, bbox, at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [item.id, item.userId, item.sport, item.type, item.areaM2 ?? 0,
          JSON.stringify(item.bbox ?? null), item.at]
      );
    }
    // 用户与反馈也要按快照收敛：早期镜像只删领地/会话/账本/通知/token，
    // 删掉的账号和反馈会留在 PG 里，切主写回读时会被“复活”。
    await client.query('DELETE FROM feedback WHERE NOT (id = ANY($1::text[]))',
      [(db.feedback ?? []).map((item) => item.id)]);
    await client.query('DELETE FROM users WHERE NOT (id = ANY($1::text[]))',
      [valuesOf(db.users).map((item) => item.id)]);
    await client.query('DELETE FROM territories WHERE NOT (id = ANY($1::text[]))',
      [valuesOf(db.territories).map((item) => item.id)]);
    await client.query('DELETE FROM sessions WHERE NOT (id = ANY($1::text[]))',
      [valuesOf(db.sessions).map((item) => item.id)]);
    await client.query('DELETE FROM ledger WHERE NOT (id = ANY($1::text[]))',
      [(db.ledger ?? []).map((item) => item.id)]);
    await client.query('DELETE FROM notifications WHERE NOT (id = ANY($1::text[]))',
      [(db.notifications ?? []).map((item) => item.id)]);
    await client.query('DELETE FROM tokens WHERE NOT (token = ANY($1::text[]))',
      [Object.keys(db.tokens ?? {})]);
    await client.query('COMMIT');
    lastSnapshot = JSON.parse(JSON.stringify(db));
    lastError = null;
    return { enabled: true };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      // ignore
    }
    lastError = error;
    throw error;
  } finally {
    client.release();
  }
}

/** 把刚从 PG 读回或刚迁移完的快照记为基线，避免下一次 save 全量重写。 */
export function seedMirrorSnapshot(db) {
  lastSnapshot = JSON.parse(JSON.stringify(db));
}
export function mirrorStatus() {
  return {
    enabled: enabled(),
    lastError: lastError === null ? null : String(lastError.message ?? lastError)
  };
}
