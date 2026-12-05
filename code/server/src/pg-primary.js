/**
 * PG 主写模式（PG_PRIMARY=1）：
 * - 启动时从 PostgreSQL 读回整份数据，PG 为空才回退 db.json；
 * - 每次 save 先在 PG 事务里落库（沿用 pg-mirror 的 upsert/删除逻辑），成功后才写 JSON 快照；
 *   PG 写失败时整个 save 失败，避免“界面显示成功、数据库没落”的静默分叉。
 * - JSON 快照保留为迁移/回滚用途，不再是运行时的事实来源。
 */
import pg from 'pg';
import { mirrorSnapshot, seedMirrorSnapshot } from './pg-mirror.js';

const { Pool } = pg;
let pool = null;

export function pgEnabled() {
  return typeof process.env.PG_URL === 'string' && process.env.PG_URL.length > 0;
}

export function pgPrimaryEnabled() {
  return pgEnabled() && process.env.PG_PRIMARY === '1';
}

function getPool() {
  if (!pgEnabled()) {
    return null;
  }
  if (pool === null) {
    pool = new Pool({ connectionString: process.env.PG_URL, max: 4 });
  }
  return pool;
}

function iso(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return value === undefined ? null : value;
}

function jsonValue(value, fallback) {
  if (value === null || value === undefined) {
    return fallback;
  }
  return value;
}

/**
 * 把各表的行映射成 JSON 快照结构（纯函数，便于单测）。
 * rows: { users, tokens, territories, sessions, ledger, notifications, feedback,
 *         seasonScores, seasonRewardClaims, bountyAwards, changes }
 */
export function buildSnapshotFromRows(rows) {
  const users = {};
  for (const row of rows.users ?? []) {
    users[row.id] = {
      id: row.id,
      nickname: row.nickname,
      shortCode: row.short_code,
      avatarUrl: row.avatar_url === undefined ? null : row.avatar_url,
      openId: row.open_id === undefined ? null : row.open_id,
      createdAt: iso(row.created_at)
    };
  }
  const tokens = {};
  for (const row of rows.tokens ?? []) {
    tokens[row.token] = { userId: row.user_id, createdAt: iso(row.created_at) };
  }
  const territories = {};
  for (const row of rows.territories ?? []) {
    territories[row.id] = {
      id: row.id,
      lineageId: row.lineage_id,
      userId: row.user_id,
      sport: row.sport,
      name: row.name ?? '',
      emblem: row.emblem ?? '',
      areaM2: row.area_m2 ?? 0,
      geometry: jsonValue(row.geometry, null),
      acquiredAt: iso(row.acquired_at),
      updatedAt: iso(row.updated_at),
      revision: row.revision ?? 1,
      lineageEvents: jsonValue(row.lineage_events, [])
    };
  }
  const sessions = {};
  for (const row of rows.sessions ?? []) {
    sessions[row.id] = {
      id: row.id,
      userId: row.user_id,
      sport: row.sport,
      status: row.status,
      startedAt: iso(row.started_at),
      endedAt: iso(row.ended_at),
      distanceM: row.distance_m ?? 0,
      durationS: row.duration_s ?? 0,
      movingDurationS: row.moving_duration_s ?? 0,
      result: row.result ?? null,
      netGainM2: row.net_gain_m2 ?? 0,
      gainedFromOthersM2: row.gained_from_others_m2 ?? 0,
      grantedAreaM2: row.granted_area_m2 ?? 0,
      reason: row.reason ?? null,
      points: jsonValue(row.points, []),
      finish: jsonValue(row.finish, null),
      pausedAt: iso(row.paused_at),
      pauses: jsonValue(row.pauses, []),
      createdAt: iso(row.created_at),
      pausedTotalMs: row.paused_total_ms ?? 0
    };
  }
  const ledger = (rows.ledger ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    sport: row.sport,
    event: row.event,
    areaM2: row.area_m2 ?? 0,
    counterPartyUserId: row.counter_party_user_id ?? null,
    counterPartyNickname: row.counter_party_nickname ?? null,
    sessionId: row.session_id ?? null,
    occurredAt: iso(row.occurred_at)
  }));
  const notifications = (rows.notifications ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    sport: row.sport,
    event: row.event,
    areaM2: row.area_m2 ?? 0,
    counterPartyUserId: row.counter_party_user_id ?? null,
    territoryId: row.territory_id ?? null,
    bbox: jsonValue(row.bbox, null),
    geometry: jsonValue(row.geometry, null),
    read: row.read === true,
    reclaimed: row.reclaimed === true,
    occurredAt: iso(row.occurred_at)
  }));
  const feedback = (rows.feedback ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    nicknameSnapshot: row.nickname_snapshot,
    type: row.type,
    category: row.category,
    content: row.content,
    contact: row.contact ?? '',
    appVersion: row.app_version ?? '',
    versionCode: row.version_code ?? 0,
    platform: row.platform ?? '',
    deviceModel: row.device_model ?? '',
    osVersion: row.os_version ?? '',
    logText: row.log_text ?? '',
    status: row.status,
    reply: row.reply ?? '',
    adminNote: row.admin_note ?? '',
    history: jsonValue(row.history, []),
    images: jsonValue(row.images, []),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  }));
  const seasonScores = (rows.seasonScores ?? []).map((row) => ({
    userId: row.user_id,
    sport: row.sport,
    weekId: row.week_id,
    points: row.points ?? 0,
    dailyPoints: row.daily_points ?? 0,
    dayKey: row.day_key,
    updatedAt: iso(row.updated_at)
  }));
  const seasonRewardClaims = (rows.seasonRewardClaims ?? []).map((row) => ({
    userId: row.user_id,
    sport: row.sport,
    weekId: row.week_id,
    threshold: row.threshold,
    claimedAt: iso(row.claimed_at)
  }));
  const bountyAwards = (rows.bountyAwards ?? []).map((row) => ({
    userId: row.user_id,
    sport: row.sport,
    dayKey: row.day_key,
    bountyId: row.bounty_id,
    awardedAt: iso(row.awarded_at)
  }));
  const changes = (rows.changes ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    sport: row.sport,
    type: row.type,
    areaM2: row.area_m2 ?? 0,
    bbox: jsonValue(row.bbox, null),
    at: iso(row.at)
  }));
  return {
    users,
    tokens,
    territories,
    sessions,
    ledger,
    notifications,
    feedback,
    seasonScores,
    seasonRewardClaims,
    bountyAwards,
    changes
  };
}

/**
 * 从 PG 读回整份快照。没有任何用户行时返回 null（说明 PG 还是空的，调用方应回退 JSON）。
 */
export async function readPgSnapshot() {
  const clientPool = getPool();
  if (clientPool === null) {
    throw new Error('PG_URL 未配置');
  }
  const client = await clientPool.connect();
  try {
    const users = await client.query(
      'SELECT id, nickname, short_code, avatar_url, open_id, created_at FROM users');
    if (users.rowCount === 0) {
      return null;
    }
    const tokens = await client.query('SELECT token, user_id, created_at FROM tokens');
    const territories = await client.query(
      `SELECT id, lineage_id, user_id, sport, name, emblem, area_m2,
              ST_AsGeoJSON(geom)::jsonb AS geometry, acquired_at, updated_at, revision,
              lineage_events
         FROM territories`);
    const sessions = await client.query(
      `SELECT id, user_id, sport, status, started_at, ended_at, distance_m, duration_s,
              moving_duration_s, result, net_gain_m2, gained_from_others_m2, granted_area_m2,
              reason, points, finish, paused_at, pauses, created_at, paused_total_ms
         FROM sessions`);
    const ledger = await client.query(
      `SELECT id, user_id, sport, event, area_m2, counter_party_user_id,
              counter_party_nickname, session_id, occurred_at
         FROM ledger`);
    const notifications = await client.query(
      `SELECT id, user_id, sport, event, area_m2, counter_party_user_id, territory_id, bbox,
              geometry, read, reclaimed, occurred_at
         FROM notifications`);
    const feedback = await client.query(
      `SELECT id, user_id, nickname_snapshot, type, category, content, contact, app_version,
              version_code, platform, device_model, os_version, log_text, status, reply,
              admin_note, history, images, created_at, updated_at
         FROM feedback`);
    const seasonScores = await client.query(
      'SELECT user_id, sport, week_id, points, daily_points, day_key, updated_at FROM season_scores');
    const seasonRewardClaims = await client.query(
      'SELECT user_id, sport, week_id, threshold, claimed_at FROM season_reward_claims');
    const bountyAwards = await client.query(
      'SELECT user_id, sport, day_key, bounty_id, awarded_at FROM bounty_awards');
    const changes = await client.query(
      'SELECT id, user_id, sport, type, area_m2, bbox, at FROM changes');
    return buildSnapshotFromRows({
      users: users.rows,
      tokens: tokens.rows,
      territories: territories.rows,
      sessions: sessions.rows,
      ledger: ledger.rows,
      notifications: notifications.rows,
      feedback: feedback.rows,
      seasonScores: seasonScores.rows,
      seasonRewardClaims: seasonRewardClaims.rows,
      bountyAwards: bountyAwards.rows,
      changes: changes.rows
    });
  } finally {
    client.release();
  }
}

/** PG 主写：一次 save 对应一个 PG 事务，失败即抛出。 */
export async function writePgSnapshot(db) {
  await mirrorSnapshot(db);
}

/** 把刚从 PG 读回的快照记为镜像基线，避免首次 save 全量重写。 */
export function seedPgBaseline(db) {
  seedMirrorSnapshot(db);
}
