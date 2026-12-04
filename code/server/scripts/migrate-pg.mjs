/**
 * 把 JSON 快照迁移到 PostgreSQL/PostGIS。
 * 用法：node scripts/migrate-pg.mjs [db.json] [out.sql]
 * 生成 SQL 后由运维用 psql 执行；不直接连接数据库，避免把凭据写进仓库。
 */
import fs from 'node:fs';

const dbPath = process.argv[2] ?? '/var/lib/land-enclosure/db.json';
const outPath = process.argv[3] ?? '/tmp/land-enclosure-migrate.sql';
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));

function q(value) {
  if (value === undefined || value === null) {
    return 'NULL';
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

function j(value) {
  return q(JSON.stringify(value ?? null));
}

const lines = [];
lines.push('BEGIN;');
lines.push('TRUNCATE changes, bounty_awards, season_reward_claims, season_scores, feedback, notifications, ledger, sessions, territories, tokens, users CASCADE;');

for (const user of Object.values(db.users ?? {})) {
  lines.push(`INSERT INTO users (id, nickname, short_code, avatar_url, created_at) VALUES (${q(user.id)}, ${q(user.nickname)}, ${q(user.shortCode)}, ${q(user.avatarUrl)}, ${q(user.createdAt)});`);
}
for (const [token, meta] of Object.entries(db.tokens ?? {})) {
  lines.push(`INSERT INTO tokens (token, user_id, created_at) VALUES (${q(token)}, ${q(meta.userId)}, ${q(meta.createdAt)});`);
}
for (const t of Object.values(db.territories ?? {})) {
  lines.push(`INSERT INTO territories (id, lineage_id, user_id, sport, name, emblem, area_m2, geom, acquired_at, updated_at, revision, lineage_events) VALUES (${q(t.id)}, ${q(t.lineageId ?? t.id)}, ${q(t.userId)}, ${q(t.sport)}, ${q(t.name ?? '')}, ${q(t.emblem ?? '')}, ${Number(t.areaM2 ?? 0)}, ST_GeomFromGeoJSON(${q(JSON.stringify(t.geometry))})::geography, ${q(t.acquiredAt)}, ${q(t.updatedAt)}, ${Number(t.revision ?? 1)}, ${j(t.lineageEvents ?? [])});`);
}
for (const s of Object.values(db.sessions ?? {})) {
  lines.push(`INSERT INTO sessions (id, user_id, sport, status, started_at, ended_at, distance_m, duration_s, moving_duration_s, result, net_gain_m2, gained_from_others_m2, granted_area_m2, reason, points, finish, paused_at, pauses) VALUES (${q(s.id)}, ${q(s.userId)}, ${q(s.sport)}, ${q(s.status)}, ${q(s.startedAt)}, ${q(s.endedAt)}, ${Number(s.distanceM ?? 0)}, ${Number(s.durationS ?? 0)}, ${Number(s.movingDurationS ?? 0)}, ${q(s.result)}, ${Number(s.netGainM2 ?? 0)}, ${Number(s.gainedFromOthersM2 ?? 0)}, ${Number(s.grantedAreaM2 ?? 0)}, ${q(s.reason)}, ${j(s.points ?? [])}, ${j(s.finish ?? null)}, ${q(s.pausedAt)}, ${j(s.pauses ?? [])});`);
}
for (const item of db.ledger ?? []) {
  lines.push(`INSERT INTO ledger (id, user_id, sport, event, area_m2, counter_party_user_id, session_id, occurred_at) VALUES (${q(item.id)}, ${q(item.userId)}, ${q(item.sport)}, ${q(item.event)}, ${Number(item.areaM2 ?? 0)}, ${q(item.counterPartyUserId)}, ${q(item.sessionId)}, ${q(item.occurredAt)});`);
}
for (const item of db.notifications ?? []) {
  lines.push(`INSERT INTO notifications (id, user_id, sport, event, area_m2, counter_party_user_id, territory_id, bbox, read, reclaimed, occurred_at) VALUES (${q(item.id)}, ${q(item.userId)}, ${q(item.sport)}, ${q(item.event)}, ${Number(item.areaM2 ?? 0)}, ${q(item.counterPartyUserId)}, ${q(item.territoryId)}, ${j(item.bbox ?? null)}, ${item.read === true}, ${item.reclaimed === true}, ${q(item.occurredAt)});`);
}
for (const item of db.feedback ?? []) {
  lines.push(`INSERT INTO feedback (id, user_id, nickname_snapshot, type, category, content, contact, app_version, version_code, platform, device_model, os_version, log_text, status, reply, admin_note, history, created_at, updated_at) VALUES (${q(item.id)}, ${q(item.userId)}, ${q(item.nicknameSnapshot)}, ${q(item.type)}, ${q(item.category)}, ${q(item.content)}, ${q(item.contact)}, ${q(item.appVersion)}, ${Number(item.versionCode ?? 0)}, ${q(item.platform)}, ${q(item.deviceModel)}, ${q(item.osVersion)}, ${q(item.logText)}, ${q(item.status)}, ${q(item.reply ?? '')}, ${q(item.adminNote ?? '')}, ${j(item.history ?? [])}, ${q(item.createdAt)}, ${q(item.updatedAt)});`);
}
for (const item of db.seasonScores ?? []) {
  lines.push(`INSERT INTO season_scores (user_id, sport, week_id, points, daily_points, day_key, updated_at) VALUES (${q(item.userId)}, ${q(item.sport)}, ${q(item.weekId)}, ${Number(item.points ?? 0)}, ${Number(item.dailyPoints ?? 0)}, ${q(item.dayKey)}, ${q(item.updatedAt)});`);
}
for (const item of db.seasonRewardClaims ?? []) {
  lines.push(`INSERT INTO season_reward_claims (user_id, sport, week_id, threshold, claimed_at) VALUES (${q(item.userId)}, ${q(item.sport)}, ${q(item.weekId)}, ${Number(item.threshold)}, ${q(item.claimedAt)});`);
}
for (const item of db.bountyAwards ?? []) {
  lines.push(`INSERT INTO bounty_awards (user_id, sport, day_key, bounty_id, awarded_at) VALUES (${q(item.userId)}, ${q(item.sport)}, ${q(item.dayKey)}, ${q(item.bountyId)}, ${q(item.awardedAt)});`);
}
for (const item of db.changes ?? []) {
  lines.push(`INSERT INTO changes (id, user_id, sport, type, area_m2, bbox, at) VALUES (${q(item.id)}, ${q(item.userId)}, ${q(item.sport)}, ${q(item.type)}, ${Number(item.areaM2 ?? 0)}, ${j(item.bbox ?? null)}, ${q(item.at)});`);
}
lines.push('COMMIT;');
fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
console.log(JSON.stringify({
  outPath,
  users: Object.keys(db.users ?? {}).length,
  territories: Object.keys(db.territories ?? {}).length,
  sessions: Object.keys(db.sessions ?? {}).length,
  ledger: (db.ledger ?? []).length,
  notifications: (db.notifications ?? []).length,
  feedback: (db.feedback ?? []).length
}, null, 2));
