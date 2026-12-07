/** P0：领地视口读取切到 PostGIS；未配置或失败由 API 回退 JSON。 */
import pg from 'pg';
import { SPORTS, TRACK_POLICY } from './config.js';
import { cityForGeometry } from './city.js';
import { geometryCentroid } from './geo.js';
import { cityForUserSport } from './leaderboard.js';
import { buildPassportFromData } from './passport.js';
import { publicUser, round, sessionPreview, sessionSummary } from './store.js';

let pool = null;

function getPool() {
  if (typeof process.env.PG_URL !== 'string' || process.env.PG_URL.length === 0) {
    return null;
  }
  if (pool === null) {
    pool = new pg.Pool({ connectionString: process.env.PG_URL, max: 4 });
  }
  return pool;
}

export async function layerSummariesPg(userId) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const result = {};
  for (const sport of SPORTS) {
    result[sport] = {
      sport,
      areaM2: 0,
      territoryCount: 0,
      gainedTotalM2: 0,
      lostTotalM2: 0,
      sessionCount: 0,
      closedCount: 0,
      distanceM: 0,
      durationS: 0
    };
  }
  const territories = await clientPool.query(
    `SELECT sport, COALESCE(SUM(area_m2), 0) AS area, COUNT(*)::int AS count
     FROM territories WHERE user_id = $1 GROUP BY sport`,
    [userId]
  );
  for (const row of territories.rows) {
    if (result[row.sport]) {
      result[row.sport].areaM2 = round(Number(row.area));
      result[row.sport].territoryCount = Number(row.count);
    }
  }
  const sessions = await clientPool.query(
    `SELECT sport,
       COUNT(*) FILTER (WHERE status = 'finished')::int AS finished,
       COUNT(*) FILTER (WHERE status = 'finished' AND result = 'granted')::int AS closed,
       COALESCE(SUM(distance_m) FILTER (WHERE status = 'finished'), 0) AS distance,
       COALESCE(SUM(duration_s) FILTER (WHERE status = 'finished'), 0) AS duration
     FROM sessions WHERE user_id = $1 GROUP BY sport`,
    [userId]
  );
  for (const row of sessions.rows) {
    if (result[row.sport]) {
      result[row.sport].sessionCount = Number(row.finished);
      result[row.sport].closedCount = Number(row.closed);
      result[row.sport].distanceM = round(Number(row.distance));
      result[row.sport].durationS = round(Number(row.duration));
    }
  }
  const ledger = await clientPool.query(
    `SELECT sport,
       COALESCE(SUM(area_m2) FILTER (WHERE event = 'gain'), 0) AS gained,
       COALESCE(SUM(area_m2) FILTER (WHERE event IN ('partial_lost', 'whole_lost', 'abandon')), 0) AS lost
     FROM ledger WHERE user_id = $1 GROUP BY sport`,
    [userId]
  );
  for (const row of ledger.rows) {
    if (result[row.sport]) {
      result[row.sport].gainedTotalM2 = round(Number(row.gained));
      result[row.sport].lostTotalM2 = round(Number(row.lost));
    }
  }
  return result;
}

function sessionFromRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    sport: row.sport,
    status: row.status,
    startedAt: row.started_at?.toISOString?.() ?? row.started_at,
    endedAt: row.ended_at?.toISOString?.() ?? row.ended_at,
    distanceM: Number(row.distance_m ?? 0),
    durationS: Number(row.duration_s ?? 0),
    movingDurationS: Number(row.moving_duration_s ?? 0),
    result: row.result ?? 'pending',
    netGainM2: Number(row.net_gain_m2 ?? 0),
    gainedFromOthersM2: Number(row.gained_from_others_m2 ?? 0),
    grantedAreaM2: Number(row.granted_area_m2 ?? 0),
    reason: row.reason ?? null,
    points: Array.isArray(row.points) ? row.points : [],
    finish: row.finish ?? null,
    pausedAt: row.paused_at?.toISOString?.() ?? row.paused_at,
    pauses: Array.isArray(row.pauses) ? row.pauses : []
  };
}

export async function listSessionsPg(userId, limit, before = null, sport = null) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const params = [userId, limit + 1];
  let where = 'user_id = $1';
  if (sport !== null) {
    params.push(sport);
    where += ` AND sport = $${params.length}`;
  }
  if (before !== null) {
    params.push(before);
    where += ` AND started_at < $${params.length}`;
  }
  const result = await clientPool.query(
    `SELECT * FROM sessions WHERE ${where}
     ORDER BY started_at DESC, id DESC LIMIT $2`,
    params
  );
  const rows = result.rows;
  const hasMore = rows.length > limit;
  const sessions = rows.slice(0, limit).map((row) => {
    const session = sessionFromRow(row);
    return { ...sessionSummary(session), preview: sessionPreview(session.points) };
  });
  return {
    sessions,
    hasMore,
    nextBefore: sessions.length > 0 ? sessions[sessions.length - 1].startedAt : null
  };
}

export async function sessionDetailPg(id, userId) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const result = await clientPool.query(
    'SELECT * FROM sessions WHERE id = $1 AND user_id = $2',
    [id, userId]
  );
  if (result.rows.length === 0) {
    return null;
  }
  const session = sessionFromRow(result.rows[0]);
  return {
    session: sessionSummary(session),
    points: session.points
  };
}

export async function listNotificationsPg(userId, limit) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const result = await clientPool.query(
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY occurred_at DESC LIMIT $2',
    [userId, limit]
  );
  return result.rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    sport: row.sport,
    event: row.event,
    areaM2: Number(row.area_m2 ?? 0),
    counterPartyUserId: row.counter_party_user_id,
    territoryId: row.territory_id,
    bbox: row.bbox,
    read: row.read === true,
    reclaimed: row.reclaimed === true,
    occurredAt: row.occurred_at?.toISOString?.() ?? row.occurred_at
  }));
}

export async function unreadNotificationCountPg(userId) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const result = await clientPool.query(
    'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false',
    [userId]
  );
  return Number(result.rows[0]?.count ?? 0);
}

export async function listLedgerPg(userId, sport, limit) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const result = await clientPool.query(
    `SELECT * FROM ledger WHERE user_id = $1
       AND ($2::text IS NULL OR sport = $2)
     ORDER BY occurred_at DESC LIMIT $3`,
    [userId, sport ?? null, limit]
  );
  return result.rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    sport: row.sport,
    event: row.event,
    areaM2: Number(row.area_m2 ?? 0),
    counterPartyUserId: row.counter_party_user_id,
    sessionId: row.session_id,
    occurredAt: row.occurred_at?.toISOString?.() ?? row.occurred_at
  }));
}

export async function seasonLeaderboardPg(store, sport, scope, weekId, currentUserId) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const result = await clientPool.query(
    `SELECT s.user_id, s.points, u.nickname, u.short_code, u.avatar_url, u.created_at,
       d.city
     FROM season_scores s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN LATERAL (
       SELECT districts.city
       FROM territories t
       JOIN districts ON ST_Contains(
         districts.geom::geometry,
         ST_Centroid(t.geom::geometry)
       )
       WHERE t.user_id = s.user_id AND t.sport = $1
       ORDER BY t.area_m2 DESC
       LIMIT 1
     ) d ON true
     WHERE s.week_id = $2 AND s.sport = $1
     ORDER BY s.points DESC, u.created_at ASC, s.user_id ASC`,
    [sport, weekId]
  );
  let userCity = null;
  try {
    userCity = await cityForUserPg(currentUserId, sport);
  } catch (error) {
    userCity = null;
  }
  const rows = result.rows
    .map((row) => ({
      points: Number(row.points ?? 0),
      city: row.city ?? null,
      user: publicUser({
        id: row.user_id,
        nickname: row.nickname,
        shortCode: row.short_code,
        avatarUrl: row.avatar_url,
        createdAt: row.created_at?.toISOString?.() ?? row.created_at
      })
    }))
    .filter((item) => scope === 'national' || (userCity !== null && item.city === userCity));
  const entries = rows.slice(0, 100).map((item, index) => ({
    rank: index + 1,
    points: item.points,
    user: item.user,
    city: item.city
  }));
  const selfIndex = rows.findIndex((item) => item.user.id === currentUserId);
  return {
    sport,
    scope,
    weekId,
    city: userCity,
    entries,
    self: selfIndex >= 0 ? {
      rank: selfIndex + 1,
      points: rows[selfIndex].points,
      user: rows[selfIndex].user,
      city: rows[selfIndex].city
    } : null
  };
}

export async function cityForUserPg(userId, sport = null) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const params = [userId];
  let where = 'user_id = $1';
  if (sport !== null) {
    params.push(sport);
    where += ' AND sport = $2';
  }
  const result = await clientPool.query(
    `SELECT ST_AsGeoJSON(ST_Centroid(geom::geometry)) AS centroid
     FROM territories WHERE ${where}
     ORDER BY area_m2 DESC, updated_at DESC LIMIT 1`,
    params
  );
  if (result.rows.length === 0) {
    return null;
  }
  const center = JSON.parse(result.rows[0].centroid);
  const [lng, lat] = Array.isArray(center.coordinates) ? center.coordinates : [];
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return null;
  }
  return cityForPointPg(lng, lat);
}

export async function passportPg(userId) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const sessionsResult = await clientPool.query(
    `SELECT * FROM sessions WHERE user_id = $1 AND status = 'finished'
     ORDER BY started_at DESC LIMIT 500`,
    [userId]
  );
  const territoriesResult = await clientPool.query(
    `SELECT id, area_m2, revision, lineage_events
     FROM territories WHERE user_id = $1`,
    [userId]
  );
  return buildPassportFromData({
    sessions: sessionsResult.rows.map(sessionFromRow),
    territories: territoriesResult.rows.map((row) => ({
      areaM2: Number(row.area_m2 ?? 0),
      revision: Number(row.revision ?? 1),
      lineageEvents: Array.isArray(row.lineage_events) ? row.lineage_events : []
    }))
  });
}

export async function cityForPointPg(lng, lat) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const result = await clientPool.query(
    `SELECT city FROM districts
     WHERE ST_Contains(geom::geometry, ST_SetSRID(ST_MakePoint($1, $2), 4326))
     LIMIT 1`,
    [lng, lat]
  );
  return result.rows[0]?.city ?? null;
}

export async function leaderboardNationalPg(sport, currentUserId) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const result = await clientPool.query(
    `SELECT t.user_id, SUM(t.area_m2) AS area,
       u.nickname, u.short_code, u.avatar_url, u.created_at
     FROM territories t
     JOIN users u ON u.id = t.user_id
     WHERE t.sport = $1
     GROUP BY t.user_id, u.nickname, u.short_code, u.avatar_url, u.created_at
     HAVING SUM(t.area_m2) > 0
     ORDER BY SUM(t.area_m2) DESC, u.created_at ASC, t.user_id ASC`,
    [sport]
  );
  const ranked = result.rows.map((row, index) => ({
    rank: index + 1,
    user: publicUser({
      id: row.user_id,
      nickname: row.nickname,
      shortCode: row.short_code,
      avatarUrl: row.avatar_url,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at
    }),
    areaM2: round(Number(row.area))
  }));
  return {
    sport,
    scope: 'national',
    city: null,
    entries: ranked.slice(0, 100),
    me: ranked.find((entry) => entry.user.id === currentUserId) ?? null,
    total: ranked.length
  };
}

export async function leaderboardCityPg(store, sport, city, currentUserId) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const filterCity = city || cityForUserSport(store, currentUserId, sport);
  if (filterCity === null) {
    return { sport, scope: 'city', city: null, entries: [], me: null };
  }
  const result = await clientPool.query(
    `SELECT t.user_id, t.area_m2, ST_AsGeoJSON(t.geom::geometry) AS geometry,
       u.nickname, u.short_code, u.avatar_url, u.created_at
     FROM territories t JOIN users u ON u.id = t.user_id
     WHERE t.sport = $1
     ORDER BY t.area_m2 DESC`,
    [sport]
  );
  const byUser = new Map();
  for (const row of result.rows) {
    let item = byUser.get(row.user_id);
    if (!item) {
      const geometry = JSON.parse(row.geometry);
      const center = geometryCentroid(geometry);
      const districtCity = await cityForPointPg(center.lng, center.lat);
      item = {
        user: {
          id: row.user_id,
          nickname: row.nickname,
          shortCode: row.short_code,
          avatarUrl: row.avatar_url,
          createdAt: row.created_at?.toISOString?.() ?? row.created_at
        },
        areaM2: 0,
        city: districtCity ?? cityForGeometry(geometry)
      };
      byUser.set(row.user_id, item);
    }
    item.areaM2 += Number(row.area_m2 ?? 0);
  }
  const rows = [...byUser.values()]
    .filter((item) => item.areaM2 > 0 && item.city === filterCity)
    .sort((a, b) => {
      if (b.areaM2 !== a.areaM2) {
        return b.areaM2 - a.areaM2;
      }
      const created = String(a.user.createdAt).localeCompare(String(b.user.createdAt));
      if (created !== 0) {
        return created;
      }
      return String(a.user.id).localeCompare(String(b.user.id));
    });
  const ranked = rows.map((row, index) => ({
    rank: index + 1,
    user: publicUser(row.user),
    areaM2: round(row.areaM2)
  }));
  return {
    sport,
    scope: 'city',
    city: filterCity,
    entries: ranked.slice(0, 100),
    me: ranked.find((entry) => entry.user.id === currentUserId) ?? null
  };
}

export function pgReadEnabled() {
  return process.env.PG_READ_TERRITORIES === '1' && getPool() !== null;
}

export async function listTerritoriesPg(sport, bbox, zoom) {
  const clientPool = getPool();
  if (clientPool === null) {
    return null;
  }
  const simplified = zoom < TRACK_POLICY.SIMPLIFY_ZOOM;
  const minArea = simplified ? TRACK_POLICY.SIMPLIFY_MIN_AREA_M2 : 0;
  const result = await clientPool.query(
    `SELECT t.id, t.lineage_id, t.user_id, t.sport, t.name, t.emblem,
       t.area_m2, t.acquired_at, t.updated_at, t.revision,
       ST_AsGeoJSON(CASE WHEN $6 THEN
         ST_SimplifyPreserveTopology(t.geom::geometry, $7)
       ELSE t.geom::geometry END) AS geometry,
       u.nickname, u.short_code, u.avatar_url, u.created_at AS user_created_at
     FROM territories t
     JOIN users u ON u.id = t.user_id
     WHERE t.sport = $1
       AND t.area_m2 >= $2
       AND ST_Intersects(t.geom, ST_MakeEnvelope($3, $4, $5, $8, 4326)::geography)
     ORDER BY t.area_m2 DESC, t.id
     LIMIT 301`,
    [sport, minArea, bbox[0], bbox[1], bbox[2],
      simplified, TRACK_POLICY.LIST_SIMPLIFY_TOLERANCE_M, bbox[3]]
  );
  const truncated = result.rows.length > TRACK_POLICY.MAX_TERRITORIES;
  const rows = result.rows.slice(0, TRACK_POLICY.MAX_TERRITORIES);
  const territories = rows.map((row) => ({
    id: row.id,
    lineageId: row.lineage_id,
    name: row.name ?? '',
    emblem: row.emblem ?? '',
    renamedAt: null,
    revision: row.revision ?? 1,
    lineageEvents: [],
    sport: row.sport,
    owner: {
      id: row.user_id,
      nickname: row.nickname,
      shortCode: row.short_code,
      avatarUrl: row.avatar_url ?? null,
      createdAt: row.user_created_at
    },
    areaM2: round(row.area_m2),
    geometry: JSON.parse(row.geometry),
    acquiredAt: row.acquired_at,
    updatedAt: row.updated_at
  }));
  return { territories, truncated };
}
