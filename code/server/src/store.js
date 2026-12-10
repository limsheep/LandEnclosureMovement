/**
 * JSON 文件快照持久化 + 领域查询。
 *
 * 生产环境应换 PostgreSQL / PostGIS：领地几何、相交、差集、面积都在数据库里
 * 用 geography 完成，并用行锁或串行事务保证同一运动层的提交顺序（PRD 7.1、7.4）。
 * 本实现用 data/db.json 保存全量快照，先写临时文件再 rename；API 层用
 * async mutex 把同一运动层的 finish 串行化，模拟“按提交顺序裁决”。
 */

import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SPORTS, RESULTS } from './config.js';
import { normalizeMultiPolygon } from './geo.js';
import { mirrorSnapshot } from './pg-mirror.js';
import { pgPrimaryEnabled, readPgSnapshot, seedPgBaseline, writePgSnapshot } from './pg-primary.js';

const DEFAULT_DB = () => ({
  version: 1,
  users: {},
  tokens: {},
  sessions: {},
  territories: {},
  ledger: [],
  notifications: [],
  seasonScores: [],
  seasonRewardClaims: [],
  bountyAwards: [],
  changes: [],
  feedback: [],
  memberships: {},
  inkLots: [],
  inkClaims: [],
  inkLedger: [],
  memberOrders: [],
  memberEvents: []
});

const SHORT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function nowIso() {
  return new Date().toISOString();
}

function generateShortCode(db) {
  for (let attempt = 0; attempt < 1000; attempt++) {
    let code = '';
    const bytes = randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += SHORT_CODE_ALPHABET[bytes[i] % SHORT_CODE_ALPHABET.length];
    }
    const exists = Object.values(db.users).some((user) => user.shortCode === code);
    if (!exists) {
      return code;
    }
  }
  throw new Error('无法生成唯一短号');
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function publicUser(user) {
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    nickname: user.nickname,
    shortCode: user.shortCode,
    avatarUrl: user.avatarUrl ?? null,
    createdAt: user.createdAt
  };
}

export function sessionSummary(session) {
  let avgPaceSecPerKm = null;
  let avgSpeedKmh = null;
  if (session.distanceM > 0 && session.durationS > 0) {
    if (session.sport === 'ride') {
      avgSpeedKmh = (session.distanceM / 1000) / (session.durationS / 3600);
    } else {
      avgPaceSecPerKm = session.durationS / (session.distanceM / 1000);
    }
  }
  return {
    id: session.id,
    sport: session.sport,
    status: session.status,
    startedAt: session.startedAt,
    endedAt: session.endedAt ?? null,
    distanceM: round(session.distanceM),
    durationS: round(session.durationS),
    movingDurationS: round(session.movingDurationS),
    avgPaceSecPerKm: avgPaceSecPerKm === null ? null : round(avgPaceSecPerKm, 1),
    avgSpeedKmh: avgSpeedKmh === null ? null : round(avgSpeedKmh, 2),
    result: session.result ?? RESULTS.PENDING,
    // 这块记录圈出的领地 id（结算时记在 finish 里），记录详情据此直接打开战报卡。
    territoryId: session.finish?.territoryId ?? null,
    netGainM2: round(session.netGainM2 ?? 0),
    gainedFromOthersM2: round(session.gainedFromOthersM2 ?? 0),
    grantedAreaM2: round(session.grantedAreaM2 ?? 0),
    reason: session.reason ?? null
  };
}

export function round(value, digits = 2) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

/**
 * 列表用的轨迹预览：最多 28 个点，够画 56×56 的缩略图。
 * 换机后本机没有点列，列表靠它画轨迹剪影。
 */
export function sessionPreview(points, maxPoints = 28) {
  if (!Array.isArray(points) || points.length === 0) {
    return [];
  }
  const pick = (point) => [round(point.lng, 6), round(point.lat, 6)];
  if (points.length <= maxPoints) {
    return points.map(pick);
  }
  const step = (points.length - 1) / (maxPoints - 1);
  const out = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(pick(points[Math.round(i * step)]));
  }
  return out;
}

function removeAvatarFiles(dir, userId) {
  if (!dir) {
    return;
  }
  for (const ext of ['jpg', 'png', 'webp']) {
    try {
      fs.rmSync(path.join(dir, `${userId}.${ext}`), { force: true });
    } catch {
      // 头像清理是尽力而为，不阻断注销。
    }
  }
}

export function createStore({ filePath = null, avatarDir = null, pgPrimary = null } = {}) {
  let db = DEFAULT_DB();
  let saveChain = Promise.resolve();
  const resolvedAvatarDir = avatarDir !== null
    ? avatarDir
    : (filePath ? path.join(path.dirname(filePath), 'avatars') : null);
  // 反馈截图和头像放在数据目录下并列的位置：<data>/feedback/<feedbackId>-<n>.<ext>
  const resolvedFeedbackDir = resolvedAvatarDir
    ? path.join(path.dirname(resolvedAvatarDir), 'feedback')
    : null;

  if (filePath) {
    try {
      const text = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(text);
      db = {
        ...DEFAULT_DB(),
        ...parsed,
        users: parsed.users ?? {},
        tokens: parsed.tokens ?? {},
        sessions: parsed.sessions ?? {},
        territories: parsed.territories ?? {},
        ledger: Array.isArray(parsed.ledger) ? parsed.ledger : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        seasonScores: Array.isArray(parsed.seasonScores) ? parsed.seasonScores : [],
        seasonRewardClaims: Array.isArray(parsed.seasonRewardClaims)
          ? parsed.seasonRewardClaims : [],
        bountyAwards: Array.isArray(parsed.bountyAwards) ? parsed.bountyAwards : [],
        changes: Array.isArray(parsed.changes) ? parsed.changes : [],
        feedback: Array.isArray(parsed.feedback) ? parsed.feedback : [],
        memberships: parsed.memberships && typeof parsed.memberships === 'object'
          ? parsed.memberships : {},
        inkLots: Array.isArray(parsed.inkLots) ? parsed.inkLots : [],
        inkClaims: Array.isArray(parsed.inkClaims) ? parsed.inkClaims : [],
        inkLedger: Array.isArray(parsed.inkLedger) ? parsed.inkLedger : [],
        memberOrders: Array.isArray(parsed.memberOrders) ? parsed.memberOrders : [],
        memberEvents: Array.isArray(parsed.memberEvents) ? parsed.memberEvents : []
      };
      // 旧快照可能没有 finish 字段，补默认值。
      for (const session of Object.values(db.sessions)) {
        if (session.finish === undefined) {
          session.finish = null;
        }
        if (!Array.isArray(session.points)) {
          session.points = [];
        }
        if (!Array.isArray(session.pauses)) {
          session.pauses = [];
        }
      }
      // D9 兼容旧快照：老领地补 lineageId / revision / lineageEvents。
      for (const territory of Object.values(db.territories)) {
        if (typeof territory.lineageId !== 'string' || territory.lineageId.length === 0) {
          territory.lineageId = territory.id;
        }
        if (!Number.isInteger(territory.revision) || territory.revision < 1) {
          territory.revision = 1;
        }
        if (typeof territory.name !== 'string') {
          territory.name = '';
        }
        if (typeof territory.emblem !== 'string') {
          territory.emblem = '';
        }
        if (!Array.isArray(territory.lineageEvents)) {
          territory.lineageEvents = [];
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw new Error(`读取数据文件失败 ${filePath}: ${error.message}`);
      }
    }
  }

  // PG 主写：默认跟随 PG_PRIMARY 环境变量；显式传参优先。
  const pgModeRequested = pgPrimary === null ? pgPrimaryEnabled() : pgPrimary === true;
  let pgMode = false;
  let readyPromise = null;

  async function hydrateFromPg() {
    if (!pgModeRequested) {
      return;
    }
    const snapshot = await readPgSnapshot();
    if (snapshot === null) {
      // PG 还是空的（没跑过迁移）：继续用 db.json，不做主写。
      console.warn('[pg-primary] PG 没有数据，继续使用 db.json 快照');
      return;
    }
    db = { ...db, ...snapshot };
    seedPgBaseline(db);
    pgMode = true;
  }
  async function writeJsonSnapshot() {
    if (!filePath) {
      return;
    }
    const dir = path.dirname(filePath);
    await fs.promises.mkdir(dir, { recursive: true });
    const tmp = `${filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(db), 'utf8');
    try {
      await fs.promises.rename(tmp, filePath);
    } catch (error) {
      if (error.code === 'EEXIST' || error.code === 'EPERM' || error.code === 'EACCES') {
        await fs.promises.rm(filePath, { force: true });
        await fs.promises.rename(tmp, filePath);
      } else {
        await fs.promises.rm(tmp, { force: true });
        throw error;
      }
    }
  }

  /**
   * 落库顺序：PG 主写模式先写 PG 事务，成功后才写 JSON 快照；
   * 非主写模式维持旧行为（先 JSON，再尽力镜像 PG，镜像失败只记日志）。
   */
  function persist() {
    const task = async () => {
      if (pgMode) {
        // PG 写失败直接抛出，让接口返回失败，避免静默分叉。
        await writePgSnapshot(db);
      }
      await writeJsonSnapshot();
      if (!pgMode) {
        try {
          await mirrorSnapshot(db);
        } catch (error) {
          console.error('[pg-mirror] save failed: ' + String(error?.message ?? error));
        }
      }
    };
    saveChain = saveChain.then(task, task);
    return saveChain;
  }

  const store = {
    filePath,
    avatarDir: resolvedAvatarDir,
    /** PG 主写模式要先完成一次回读；没开主写时直接 resolve。 */
    ready() {
      if (readyPromise === null) {
        readyPromise = hydrateFromPg();
      }
      return readyPromise;
    },

    get db() {
      return db;
    },

    /* ---------------------------------- 用户 ---------------------------------- */

    getUser(id) {
      return db.users[id] ?? null;
    },

    findUserByOpenId(openId) {
      return Object.values(db.users).find((user) => user.openId === openId) ?? null;
    },

    listUsers() {
      return Object.values(db.users);
    },

    createUser({ openId, nickname, avatarUrl = null }) {
      const user = {
        id: randomUUID(),
        openId,
        nickname,
        shortCode: generateShortCode(db),
        avatarUrl,
        createdAt: nowIso()
      };
      db.users[user.id] = user;
      return user;
    },

    updateUser(id, patch) {
      const user = db.users[id];
      if (!user) {
        return null;
      }
      Object.assign(user, patch);
      return user;
    },

    deleteUserCascade(userId) {
      for (const [id, session] of Object.entries(db.sessions)) {
        if (session.userId === userId) {
          delete db.sessions[id];
        }
      }
      for (const [id, territory] of Object.entries(db.territories)) {
        if (territory.userId === userId) {
          delete db.territories[id];
        }
      }
      db.ledger = db.ledger.filter((entry) => entry.userId !== userId);
      db.seasonScores = (db.seasonScores ?? []).filter((item) => item.userId !== userId);
      db.seasonRewardClaims = (db.seasonRewardClaims ?? [])
        .filter((item) => item.userId !== userId);
      db.bountyAwards = (db.bountyAwards ?? []).filter((item) => item.userId !== userId);
      db.changes = (db.changes ?? []).filter((item) => item.userId !== userId);
      db.notifications = db.notifications.filter((item) => item.userId !== userId);
      for (const [token, record] of Object.entries(db.tokens)) {
        if (record.userId === userId) {
          delete db.tokens[token];
        }
      }
      removeAvatarFiles(resolvedAvatarDir, userId);
      delete db.users[userId];
    },

    /* ---------------------------------- 头像 ---------------------------------- */

    saveAvatar(userId, buffer, ext) {
      if (!resolvedAvatarDir) {
        throw new Error('avatar dir is not configured');
      }
      fs.mkdirSync(resolvedAvatarDir, { recursive: true });
      for (const other of ['jpg', 'png', 'webp']) {
        if (other !== ext) {
          try {
            fs.rmSync(path.join(resolvedAvatarDir, `${userId}.${other}`), { force: true });
          } catch {
            // 旧格式清理失败不影响新头像写入。
          }
        }
      }
      const name = `${userId}.${ext}`;
      const target = path.join(resolvedAvatarDir, name);
      const tmp = path.join(resolvedAvatarDir,
        `${name}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
      fs.writeFileSync(tmp, buffer);
      try {
        fs.renameSync(tmp, target);
      } catch (error) {
        fs.rmSync(tmp, { force: true });
        throw error;
      }
      return name;
    },

    deleteAvatar(userId) {
      removeAvatarFiles(resolvedAvatarDir, userId);
    },

    avatarPath(name) {
      if (!resolvedAvatarDir || typeof name !== 'string') {
        return null;
      }
      if (!/^[0-9a-fA-F-]{36}\.(jpg|png|webp)$/.test(name)) {
        return null;
      }
      const file = path.join(resolvedAvatarDir, name);
      if (!fs.existsSync(file)) {
        return null;
      }
      return file;
    },

    /* ---------------------------------- 令牌 ---------------------------------- */

    /* -------------------------------- 反馈截图 -------------------------------- */

    saveFeedbackImage(feedbackId, index, buffer, ext) {
      if (!resolvedFeedbackDir) {
        throw new Error('feedback dir is not configured');
      }
      fs.mkdirSync(resolvedFeedbackDir, { recursive: true });
      const name = `${feedbackId}-${index}.${ext}`;
      const target = path.join(resolvedFeedbackDir, name);
      const tmp = path.join(resolvedFeedbackDir,
        `${name}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
      fs.writeFileSync(tmp, buffer);
      try {
        fs.renameSync(tmp, target);
      } catch (error) {
        fs.rmSync(tmp, { force: true });
        throw error;
      }
      return name;
    },

    feedbackImagePath(name) {
      if (!resolvedFeedbackDir || typeof name !== 'string') {
        return null;
      }
      if (!/^[0-9a-fA-F-]{36}-\d+\.(jpg|png|webp)$/.test(name)) {
        return null;
      }
      const file = path.join(resolvedFeedbackDir, name);
      if (!fs.existsSync(file)) {
        return null;
      }
      return file;
    },

    /** 删除反馈时一并清掉截图文件；文件缺失不算错。 */
    removeFeedbackImages(item) {
      if (!resolvedFeedbackDir || !item || !Array.isArray(item.images) || item.images.length === 0) {
        return;
      }
      for (const image of item.images) {
        try {
          fs.rmSync(path.join(resolvedFeedbackDir, String(image.name)), { force: true });
        } catch {
          // 清理失败不影响删除反馈本身
        }
      }
    },

    createToken(userId) {
      const token = randomBytes(32).toString('hex');
      db.tokens[token] = { userId, createdAt: nowIso() };
      return token;
    },

    getUserByToken(token) {
      const record = db.tokens[token];
      if (!record) {
        return null;
      }
      return db.users[record.userId] ?? null;
    },

    deleteToken(token) {
      delete db.tokens[token];
    },

    /* ---------------------------------- 运动 ---------------------------------- */

    createSession({ userId, sport, startedAt = nowIso() }) {
      const session = {
        id: randomUUID(),
        userId,
        sport,
        status: 'active',
        startedAt,
        endedAt: null,
        pausedAt: null,
        pausedTotalMs: 0,
        pauses: [],
        points: [],
        distanceM: 0,
        durationS: 0,
        movingDurationS: 0,
        result: RESULTS.PENDING,
        netGainM2: 0,
        gainedFromOthersM2: 0,
        grantedAreaM2: 0,
        reason: null,
        finish: null,
        createdAt: nowIso()
      };
      db.sessions[session.id] = session;
      return session;
    },

    getSession(id) {
      return db.sessions[id] ?? null;
    },

    activeSessionForUser(userId) {
      return Object.values(db.sessions).find(
        (session) => session.userId === userId && session.status === 'active'
      ) ?? null;
    },

    /**
     * 把一场永远结束不了的「进行中」会话按放弃处理（客户端杀进程 / 手机没电）。
     * 不写账本、不发通知：它本来就没有结算出任何领地。
     */
    discardSession(id, reason = '长时间没有结束，已按放弃处理') {
      const session = db.sessions[id];
      if (!session || session.status !== 'active') {
        return null;
      }
      session.status = 'finished';
      session.endedAt = session.endedAt ?? nowIso();
      session.result = RESULTS.REJECTED;
      session.reason = reason;
      session.finish = null;
      return session;
    },

    listSessionsForUser(userId, limit = 50, before = null, sport = null) {
      return Object.values(db.sessions)
        .filter((session) => session.userId === userId)
        .filter((session) => sport === null || session.sport === sport)
        .filter((session) => before === null || session.startedAt < before)
        .sort((a, b) => {
          if (a.startedAt !== b.startedAt) {
            return a.startedAt < b.startedAt ? 1 : -1;
          }
          return a.createdAt < b.createdAt ? 1 : -1;
        })
        .slice(0, limit);
    },

    deleteSession(id) {
      delete db.sessions[id];
    },

    appendPoints(session, points) {
      session.points.push(...points);
    },

    /* ---------------------------------- 领地 ---------------------------------- */

    addTerritory({ id = null, lineageId = null, name = '', emblem = '', revision = 1,
      lineageEvents = [], userId, sport, geometry, areaM2,
      acquiredAt = nowIso(), updatedAt = nowIso() }) {
      const territoryId = id ?? randomUUID();
      const territory = {
        id: territoryId,
        lineageId: lineageId ?? territoryId,
        name,
        emblem,
        revision,
        lineageEvents: Array.isArray(lineageEvents) ? lineageEvents : [],
        userId,
        sport,
        geometry: normalizeMultiPolygon(geometry),
        areaM2,
        acquiredAt,
        updatedAt
      };
      db.territories[territory.id] = territory;
      return territory;
    },

    getTerritory(id) {
      return db.territories[id] ?? null;
    },

    updateTerritory(id, patch) {
      const territory = db.territories[id];
      if (!territory) {
        return null;
      }
      Object.assign(territory, patch);
      return territory;
    },

    deleteTerritory(id) {
      delete db.territories[id];
    },

    territoriesForSport(sport) {
      return Object.values(db.territories).filter((territory) => territory.sport === sport);
    },

    territoriesForUser(userId, sport = null) {
      return Object.values(db.territories).filter(
        (territory) => territory.userId === userId && (sport === null || territory.sport === sport)
      );
    },

    layerArea(userId, sport) {
      return Object.values(db.territories)
        .filter((territory) => territory.userId === userId && territory.sport === sport)
        .reduce((sum, territory) => sum + (territory.areaM2 ?? 0), 0);
    },

    /* ---------------------------------- 账本 ---------------------------------- */

    addLedger({ userId, sport, event, areaM2, counterPartyUserId = null,
      counterPartyNickname = null, sessionId = null, occurredAt = nowIso() }) {
      const entry = {
        id: randomUUID(),
        userId,
        sport,
        event,
        areaM2,
        counterPartyUserId,
        counterPartyNickname,
        sessionId,
        occurredAt
      };
      db.ledger.push(entry);
      return entry;
    },

    listLedger(userId, { sport = null, limit = 100 } = {}) {
      return db.ledger
        .filter((entry) => entry.userId === userId && (sport === null || entry.sport === sport))
        .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1))
        .slice(0, limit);
    },

    /* ---------------------------------- 通知 ---------------------------------- */

    addNotification({ userId, sport, event, areaM2, counterPartyUserId,
      counterPartyNickname, territoryId = null, bbox = null, geometry = null,
      occurredAt = nowIso() }) {
      const notification = {
        id: randomUUID(),
        userId,
        sport,
        event,
        areaM2,
        counterPartyUserId,
        counterPartyNickname,
        territoryId,
        bbox,
        geometry,
        read: false,
        occurredAt
      };
      db.notifications.push(notification);
      return notification;
    },

    listNotifications(userId, limit = 100) {
      return db.notifications
        .filter((item) => item.userId === userId)
        .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1))
        .slice(0, limit);
    },

    unreadNotificationCount(userId) {
      return db.notifications.filter((item) => item.userId === userId && !item.read).length;
    },

    getNotification(id) {
      return db.notifications.find((item) => item.id === id) ?? null;
    },

    markNotificationRead(id) {
      const item = db.notifications.find((notification) => notification.id === id);
      if (!item) {
        return null;
      }
      item.read = true;
      return item;
    },

    addSeasonPoints({ userId, sport, weekId, dayKey, points, updatedAt = nowIso() }) {
      if (points <= 0) {
        return null;
      }
      let row = db.seasonScores.find((item) =>
        item.userId === userId && item.sport === sport && item.weekId === weekId);
      if (!row) {
        row = {
          userId,
          sport,
          weekId,
          points: 0,
          dailyPoints: 0,
          dayKey,
          updatedAt
        };
        db.seasonScores.push(row);
      }
      if (row.dayKey !== dayKey) {
        row.dayKey = dayKey;
        row.dailyPoints = 0;
      }
      const award = Math.max(0, Math.min(points, 300 - row.dailyPoints, 2000 - row.points));
      row.points += award;
      row.dailyPoints += award;
      row.updatedAt = updatedAt;
      return { row, award };
    },

    hasBountyAward(userId, sport, dayKey, bountyId) {
      return db.bountyAwards.some((item) =>
        item.userId === userId && item.sport === sport &&
        item.dayKey === dayKey && item.bountyId === bountyId);
    },

    addBountyAward({ userId, sport, dayKey, bountyId, awardedAt = nowIso() }) {
      db.bountyAwards.push({ userId, sport, dayKey, bountyId, awardedAt });
    },

    addChange({ userId, sport, type, areaM2, bbox, at = nowIso() }) {
      const change = {
        id: randomUUID(),
        userId,
        sport,
        type,
        areaM2,
        bbox,
        at
      };
      db.changes.push(change);
      // 变化图层只保留最近 7 天，防止快照无限增长。
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      db.changes = db.changes.filter((item) => Date.parse(item.at) >= cutoff);
      return change;
    },

    listChanges(sport, sinceIso, limit = 300) {
      return db.changes
        .filter((item) => item.sport === sport && item.at >= sinceIso)
        .sort((a, b) => (a.at < b.at ? 1 : -1))
        .slice(0, limit);
    },

    hasSeasonReward(userId, sport, weekId, threshold) {
      return db.seasonRewardClaims.some((item) =>
        item.userId === userId && item.sport === sport &&
        item.weekId === weekId && item.threshold === threshold);
    },

    addSeasonReward({ userId, sport, weekId, threshold, claimedAt = nowIso() }) {
      db.seasonRewardClaims.push({ userId, sport, weekId, threshold, claimedAt });
    },

    seasonScore(userId, sport, weekId) {
      return db.seasonScores.find((item) =>
        item.userId === userId && item.sport === sport && item.weekId === weekId) ?? null;
    },

    listSeasonScores(weekId, sport) {
      return db.seasonScores
        .filter((item) => item.weekId === weekId && item.sport === sport && item.points > 0)
        .sort((a, b) => {
          if (b.points !== a.points) {
            return b.points - a.points;
          }
          return a.updatedAt < b.updatedAt ? -1 : 1;
        });
    },

    markAllNotificationsRead(userId) {
      let count = 0;
      for (const item of db.notifications) {
        if (item.userId === userId && !item.read) {
          item.read = true;
          count += 1;
        }
      }
      return count;
    },

    /* ---------------------------------- 反馈 ---------------------------------- */

    createFeedback({ userId, nickname, type, category, content, contact, appVersion,
      versionCode, platform, deviceModel, osVersion, logText, images = [] }) {
      const now = nowIso();
      const item = {
        id: randomUUID(),
        userId,
        nicknameSnapshot: nickname,
        type,
        category,
        content,
        contact,
        appVersion,
        versionCode,
        platform,
        deviceModel,
        osVersion,
        logText,
        images: Array.isArray(images) ? images : [],
        status: 'new',
        reply: '',
        adminNote: '',
        history: [{ at: now, status: 'new' }],
        createdAt: now,
        updatedAt: now
      };
      db.feedback.push(item);
      return item;
    },

    listFeedback({ status = null, type = null, platform = null, q = '', limit = 50,
      offset = 0 } = {}) {
      let list = db.feedback.slice();
      if (status) {
        list = list.filter((item) => item.status === status);
      }
      if (type) {
        list = list.filter((item) => item.type === type);
      }
      if (platform === 'harmony') {
        list = list.filter((item) => /harmony/i.test(String(item.platform ?? '')));
      } else if (platform === 'android') {
        list = list.filter((item) => /android/i.test(String(item.platform ?? '')));
      }
      if (q) {
        const needle = q.toLowerCase();
        list = list.filter((item) =>
          String(item.content).toLowerCase().includes(needle) ||
          String(item.nicknameSnapshot ?? '').toLowerCase().includes(needle) ||
          String(item.contact ?? '').toLowerCase().includes(needle) ||
          String(item.id).toLowerCase().includes(needle));
      }
      list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const total = list.length;
      return { items: list.slice(offset, offset + limit), total };
    },

    getFeedback(id) {
      return db.feedback.find((item) => item.id === id) ?? null;
    },

    listFeedbackByUser(userId) {
      return db.feedback
        .filter((item) => item.userId === userId)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    },

    updateFeedback(id, patch) {
      const item = db.feedback.find((feedback) => feedback.id === id);
      if (!item) {
        return null;
      }
      const now = nowIso();
      if (item.history === undefined) {
        item.history = [{ at: item.createdAt, status: item.status ?? 'new' }];
      }
      if (patch.status !== undefined && patch.status !== item.status) {
        item.status = patch.status;
        item.history.push({ at: now, status: patch.status });
      }
      if (patch.reply !== undefined) {
        item.reply = patch.reply;
        item.history.push({ at: now, reply: patch.reply });
      }
      if (patch.adminNote !== undefined) {
        item.adminNote = patch.adminNote;
      }
      if (Array.isArray(patch.images)) {
        item.images = patch.images;
      }
      item.updatedAt = now;
      return item;
    },

    deleteFeedback(id) {
      const index = db.feedback.findIndex((item) => item.id === id);
      if (index < 0) {
        return null;
      }
      const removed = db.feedback.splice(index, 1)[0];
      this.removeFeedbackImages(removed);
      return removed;
    },

    feedbackStats() {
      const byStatus = { new: 0, in_progress: 0, resolved: 0, closed: 0 };
      const byType = { issue: 0, suggestion: 0 };
      for (const item of db.feedback) {
        if (byStatus[item.status] !== undefined) {
          byStatus[item.status] += 1;
        }
        if (byType[item.type] !== undefined) {
          byType[item.type] += 1;
        }
      }
      return { total: db.feedback.length, byStatus, byType };
    },

    feedbackCountSince(userId, sinceMs) {
      return db.feedback.filter((item) =>
        item.userId === userId && Date.parse(item.createdAt) >= sinceMs).length;
    },

    /* ---------------------------------- 序列化 ---------------------------------- */

    displayName(userId, fallback = null) {
      if (userId) {
        const user = db.users[userId];
        if (user) {
          return user.nickname;
        }
        return '已注销用户';
      }
      return fallback;
    },

    /** 编年史事件补上「谁」：写入时未必有昵称，读取时按 userId 回填，旧数据也能显示。 */
    lineageEventsView(events) {
      const list = clone(Array.isArray(events) ? events : []);
      return list.map((event) => {
        const view = { ...event };
        if (typeof event.userId === 'string' && event.userId.length > 0) {
          view.nickname = this.displayName(event.userId, event.nickname ?? '');
        }
        if (typeof event.fromUserId === 'string' && event.fromUserId.length > 0) {
          view.fromNickname = this.displayName(event.fromUserId, event.fromNickname ?? '');
        }
        if (typeof event.toUserId === 'string' && event.toUserId.length > 0) {
          view.toNickname = this.displayName(event.toUserId, event.toNickname ?? '');
        }
        return view;
      });
    },

    territoryView(territory) {
      return {
        id: territory.id,
        lineageId: territory.lineageId ?? territory.id,
        name: territory.name ?? '',
        emblem: territory.emblem ?? '',
        renamedAt: territory.renamedAt ?? null,
        revision: territory.revision ?? 1,
        lineageEvents: this.lineageEventsView(territory.lineageEvents),
        sport: territory.sport,
        owner: publicUser(db.users[territory.userId]),
        areaM2: round(territory.areaM2),
        geometry: clone(normalizeMultiPolygon(territory.geometry)),
        acquiredAt: territory.acquiredAt,
        updatedAt: territory.updatedAt
      };
    },

    ledgerView(entry) {
      return {
        id: entry.id,
        sport: entry.sport,
        event: entry.event,
        areaM2: round(entry.areaM2),
        counterPartyNickname: this.displayName(entry.counterPartyUserId, entry.counterPartyNickname),
        sessionId: entry.sessionId,
        occurredAt: entry.occurredAt
      };
    },

    notificationView(item) {
      return {
        id: item.id,
        sport: item.sport,
        event: item.event,
        areaM2: round(item.areaM2),
        counterPartyNickname: this.displayName(item.counterPartyUserId, item.counterPartyNickname),
        territoryId: item.territoryId,
        bbox: item.bbox,
        read: item.read,
        occurredAt: item.occurredAt
      };
    },

    /* ---------------------------------- 统计 ---------------------------------- */

    layerSummary(userId, sport) {
      const territories = this.territoriesForUser(userId, sport);
      const sessions = Object.values(db.sessions).filter(
        (session) => session.userId === userId && session.sport === sport
      );
      const finished = sessions.filter((session) => session.status === 'finished');
      const ledger = db.ledger.filter(
        (entry) => entry.userId === userId && entry.sport === sport
      );
      const sumEvent = (events) => ledger
        .filter((entry) => events.includes(entry.event))
        .reduce((sum, entry) => sum + entry.areaM2, 0);
      return {
        sport,
        areaM2: round(territories.reduce((sum, territory) => sum + territory.areaM2, 0)),
        territoryCount: territories.length,
        gainedTotalM2: round(sumEvent(['gain'])),
        lostTotalM2: round(sumEvent(['partial_lost', 'whole_lost', 'abandon'])),
        sessionCount: finished.length,
        closedCount: finished.filter((session) => session.result === RESULTS.GRANTED).length,
        distanceM: round(finished.reduce((sum, session) => sum + session.distanceM, 0)),
        durationS: round(finished.reduce((sum, session) => sum + session.durationS, 0))
      };
    },

    layerSummaries(userId) {
      const result = {};
      for (const sport of SPORTS) {
        result[sport] = this.layerSummary(userId, sport);
      }
      return result;
    },

    /* ---------------------------------- 持久化 ---------------------------------- */

    save: persist,
    flush: persist
  };

  return store;
}
