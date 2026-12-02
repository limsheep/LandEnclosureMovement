/**
 * /v1 Express 路由与错误码。
 *
 * 传输字段严格按 /code/API.md。所有错误响应固定为
 * { error: { code, message } }。
 */

import { randomInt, randomUUID } from 'node:crypto';
import express from 'express';
import { TRACK_POLICY, isSport } from './config.js';
import { ApiError, badRequest, conflict, forbidden, notFound, unauthorized } from './errors.js';
import { createHuaweiAuth, huaweiConfigFromEnv } from './huawei.js';
import { appendPointBatch } from './points.js';
import { withLock } from './mutex.js';
import { buildLeaderboard, cityForUser } from './leaderboard.js';
import { finishSession } from './settlement.js';
import { publicUser, sessionSummary } from './store.js';
import { bboxOfGeometry, simplifyGeometry } from './geo.js';

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function parseLimit(raw, defaultValue, max) {
  if (raw === undefined) {
    return defaultValue;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw badRequest(`limit 必须是 1–${max} 的整数`);
  }
  return value;
}

function validateNickname(raw) {
  if (typeof raw !== 'string') {
    throw badRequest('nickname 必须是字符串');
  }
  const nickname = raw.trim();
  const length = [...nickname].length;
  if (length < 2 || length > 16) {
    throw badRequest('昵称长度必须是 2–16 个字符');
  }
  return nickname;
}

function parseBbox(raw) {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw badRequest('bbox 必填，格式为 minLng,minLat,maxLng,maxLat');
  }
  const parts = raw.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) {
    throw badRequest('bbox 格式错误');
  }
  const [minLng, minLat, maxLng, maxLat] = parts;
  if (minLng < -180 || maxLng > 180 || minLat < -90 || maxLat > 90 ||
    minLng >= maxLng || minLat >= maxLat) {
    throw badRequest('bbox 范围错误');
  }
  return [minLng, minLat, maxLng, maxLat];
}

function parseZoom(raw) {
  if (raw === undefined) {
    throw badRequest('zoom 必填');
  }
  const zoom = Number(raw);
  if (!Number.isFinite(zoom) || zoom < 0 || zoom > 24) {
    throw badRequest('zoom 必须是 0–24 的数字');
  }
  return zoom;
}

function pointView(point) {
  return {
    seq: point.seq,
    lat: point.lat,
    lng: point.lng,
    altitude: point.altitude ?? null,
    accuracy: point.accuracy,
    speed: point.speed,
    t: point.t
  };
}

function geometryIntersectsBbox(geometry, bbox) {
  const box = bboxOfGeometry(geometry);
  return box[0] <= bbox[2] && box[2] >= bbox[0] && box[1] <= bbox[3] && box[3] >= bbox[1];
}

function defaultNickname(prefix) {
  return `${prefix}${String(randomInt(0, 10000)).padStart(4, '0')}`;
}

const AVATAR_EXT = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
});

function avatarMagicMatches(buffer, ext) {
  if (ext === 'jpg') {
    return buffer.length >= 3 && buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  }
  if (ext === 'png') {
    return buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
  }
  if (ext === 'webp') {
    return buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function publicAvatarBase(req) {
  const configured = (process.env.PUBLIC_BASE_URL ?? '').trim();
  if (configured.length > 0) {
    return configured.replace(/\/+$/, '');
  }
  return `${req.protocol}://${req.get('host')}`;
}

function authMiddleware(store) {
  return (req, res, next) => {
    const header = req.get('authorization');
    if (!header) {
      next(unauthorized('缺少 Authorization: Bearer token'));
      return;
    }
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (!match) {
      next(unauthorized('Authorization 必须是 Bearer token'));
      return;
    }
    const token = match[1].trim();
    const user = store.getUserByToken(token);
    if (!user) {
      next(unauthorized('token 无效或已退出登录'));
      return;
    }
    req.user = user;
    req.token = token;
    next();
  };
}

export function createApp({ store, allowDevAuth = false, now = () => new Date(), huaweiAuth = null }) {
  const app = express();
  const verifier = huaweiAuth ?? createHuaweiAuth(huaweiConfigFromEnv());
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  const router = express.Router();

  router.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  router.post('/auth/dev', asyncHandler(async (req, res) => {
    if (!allowDevAuth) {
      throw notFound('开发登录未开启');
    }
    const body = req.body ?? {};
    const nickname = body.nickname === undefined
      ? defaultNickname('跑者')
      : validateNickname(body.nickname);
    const user = store.createUser({
      openId: `dev:${randomUUID()}`,
      nickname,
      avatarUrl: null
    });
    const token = store.createToken(user.id);
    await store.save();
    res.json({ token, user: publicUser(user) });
  }));

  router.post('/auth/huawei', asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    if (typeof body.code !== 'string' || body.code.trim().length === 0) {
      throw badRequest('code 不能为空');
    }
    const code = body.code.trim();
    const suppliedNickname = body.nickname === undefined
      ? null
      : validateNickname(body.nickname);
    if (body.avatarUrl !== undefined && body.avatarUrl !== null &&
      typeof body.avatarUrl !== 'string') {
      throw badRequest('avatarUrl 必须是字符串');
    }
    if (body.idToken !== undefined && body.idToken !== null &&
      typeof body.idToken !== 'string') {
      throw badRequest('idToken 必须是字符串');
    }
    const identity = await verifier.authenticate({
      code,
      idToken: typeof body.idToken === 'string' ? body.idToken : ''
    });
    if (typeof identity.openId !== 'string' || identity.openId.length === 0) {
      throw new ApiError(401, 'AUTH_FAILED', '华为账号校验没有通过');
    }
    const openId = identity.openId;

    let user = store.findUserByOpenId(openId);
    if (!user) {
      user = store.createUser({
        openId,
        nickname: suppliedNickname ?? defaultNickname('华友'),
        avatarUrl: body.avatarUrl ?? null
      });
    } else if (user.avatarUrl === null && typeof body.avatarUrl === 'string' && body.avatarUrl.length > 0) {
      store.updateUser(user.id, { avatarUrl: body.avatarUrl });
    }
    const token = store.createToken(user.id);
    await store.save();
    res.json({ token, user: publicUser(user) });
  }));

  // 头像文件是公开资源（资料页），不走 Bearer token；文件名由服务端生成。
  router.get('/avatars/:name', (req, res, next) => {
    const file = store.avatarPath(req.params.name);
    if (file === null) {
      next(notFound('头像不存在'));
      return;
    }
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(file, (error) => {
      if (error) {
        next(error);
      }
    });
  });

  router.use(authMiddleware(store));

  router.post('/auth/logout', asyncHandler(async (req, res) => {
    store.deleteToken(req.token);
    await store.save();
    res.status(204).end();
  }));

  router.get('/me', (req, res) => {
    res.json({
      user: publicUser(req.user),
      layers: store.layerSummaries(req.user.id),
      city: cityForUser(store, req.user.id)
    });
  });

  const updateNickname = asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const nickname = validateNickname(body.nickname);
    store.updateUser(req.user.id, { nickname });
    await store.save();
    res.json({ user: publicUser(req.user) });
  });

  router.patch('/me', updateNickname);
  // HarmonyOS http 模块的 RequestMethod 没有 PATCH，提供语义完全相同的别名。
  router.post('/me/nickname', updateNickname);

  router.post('/me/avatar', asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    if (typeof body.data !== 'string' || body.data.trim().length === 0) {
      throw badRequest('data 不能为空');
    }
    if (typeof body.mimeType !== 'string') {
      throw badRequest('mimeType 不能为空');
    }
    const mimeType = body.mimeType.trim().toLowerCase();
    const ext = AVATAR_EXT[mimeType];
    if (ext === undefined) {
      throw badRequest('头像只支持 JPEG / PNG / WebP');
    }
    const data = body.data.trim();
    if (!/^[A-Za-z0-9+/=\r\n]+$/.test(data)) {
      throw badRequest('data 必须是 base64');
    }
    const buffer = Buffer.from(data, 'base64');
    if (buffer.length < 16) {
      throw badRequest('头像数据无效');
    }
    if (buffer.length > 2 * 1024 * 1024) {
      throw badRequest('头像不能超过 2 MB');
    }
    if (!avatarMagicMatches(buffer, ext)) {
      throw badRequest('头像内容与 mimeType 不符');
    }
    const filename = store.saveAvatar(req.user.id, buffer, ext);
    const avatarUrl = `${publicAvatarBase(req)}/v1/avatars/${filename}?v=${Date.now()}`;
    const user = store.updateUser(req.user.id, { avatarUrl });
    await store.save();
    res.json({ user: publicUser(user) });
  }));

  router.delete('/me', asyncHandler(async (req, res) => {
    store.deleteUserCascade(req.user.id);
    await store.save();
    res.status(204).end();
  }));

  router.post('/sessions', asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    if (!isSport(body.sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    if (store.activeSessionForUser(req.user.id)) {
      throw conflict('SESSION_ACTIVE', '还有一次运动没有结束');
    }
    const session = store.createSession({
      userId: req.user.id,
      sport: body.sport,
      startedAt: now().toISOString()
    });
    await store.save();
    res.json({ session: sessionSummary(session) });
  }));

  router.get('/sessions', (req, res) => {
    const limit = parseLimit(req.query.limit, 50, 200);
    const sessions = store.listSessionsForUser(req.user.id, limit)
      .map((session) => sessionSummary(session));
    res.json({ sessions });
  });

  router.get('/sessions/:id', (req, res) => {
    const session = store.getSession(req.params.id);
    if (!session) {
      throw notFound('运动会话不存在');
    }
    if (session.userId !== req.user.id) {
      throw forbidden('只能查看自己的运动轨迹');
    }
    res.json({
      session: sessionSummary(session),
      points: session.points.map(pointView)
    });
  });

  router.delete('/sessions/:id', asyncHandler(async (req, res) => {
    const session = store.getSession(req.params.id);
    if (!session) {
      throw notFound('运动会话不存在');
    }
    if (session.userId !== req.user.id) {
      throw forbidden('只能删除自己的运动记录');
    }
    // 删除运动记录不回滚已经发生的领地变更（PRD D7）。
    store.deleteSession(session.id);
    await store.save();
    res.status(204).end();
  }));

  router.post('/sessions/:id/points', asyncHandler(async (req, res) => {
    const session = store.getSession(req.params.id);
    if (!session) {
      throw notFound('运动会话不存在');
    }
    if (session.userId !== req.user.id) {
      throw forbidden('只能向自己的运动追加点');
    }
    if (session.status !== 'active') {
      throw badRequest('运动已经结束，不能追加轨迹点');
    }
    const body = req.body ?? {};
    const { accepted, nextSeq } = appendPointBatch(session, {
      startSeq: body.startSeq,
      points: body.points
    });
    await store.save();
    res.json({ accepted, nextSeq });
  }));

  router.post('/sessions/:id/pause', asyncHandler(async (req, res) => {
    const session = store.getSession(req.params.id);
    if (!session) {
      throw notFound('运动会话不存在');
    }
    if (session.userId !== req.user.id) {
      throw forbidden('只能暂停自己的运动');
    }
    if (session.status !== 'active') {
      throw badRequest('运动已经结束');
    }
    if (!session.pausedAt) {
      session.pausedAt = now().toISOString();
    }
    await store.save();
    res.json({ session: sessionSummary(session) });
  }));

  router.post('/sessions/:id/resume', asyncHandler(async (req, res) => {
    const session = store.getSession(req.params.id);
    if (!session) {
      throw notFound('运动会话不存在');
    }
    if (session.userId !== req.user.id) {
      throw forbidden('只能继续自己的运动');
    }
    if (session.status !== 'active') {
      throw badRequest('运动已经结束');
    }
    if (session.pausedAt) {
      const endMs = now().getTime();
      const startMs = Date.parse(session.pausedAt);
      const pausedMs = Math.max(0, endMs - startMs);
      session.pausedTotalMs += pausedMs;
      session.pauses = Array.isArray(session.pauses) ? session.pauses : [];
      session.pauses.push({ startMs, endMs });
      session.pausedAt = null;
    }
    await store.save();
    res.json({ session: sessionSummary(session) });
  }));

  router.post('/sessions/:id/finish', asyncHandler(async (req, res) => {
    const session = store.getSession(req.params.id);
    if (!session) {
      throw notFound('运动会话不存在');
    }
    if (session.userId !== req.user.id) {
      throw forbidden('只能结束自己的运动');
    }
    const body = req.body ?? {};
    const response = await withLock(`sport:${session.sport}`, () =>
      finishSession({ store, user: req.user, sessionId: session.id, body, now: now() })
    );
    res.json(response);
  }));

  router.get('/territories', (req, res) => {
    const { sport } = req.query;
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const bbox = parseBbox(req.query.bbox);
    const zoom = parseZoom(req.query.zoom);
    const simplified = zoom < TRACK_POLICY.SIMPLIFY_ZOOM;

    let territories = store.territoriesForSport(sport)
      .filter((territory) => {
        if (territory.areaM2 < (simplified ? TRACK_POLICY.SIMPLIFY_MIN_AREA_M2 : 0)) {
          return false;
        }
        return geometryIntersectsBbox(territory.geometry, bbox);
      })
      .sort((a, b) => {
        if (b.areaM2 !== a.areaM2) {
          return b.areaM2 - a.areaM2;
        }
        return String(a.id).localeCompare(String(b.id));
      });

    const truncated = territories.length > TRACK_POLICY.MAX_TERRITORIES;
    territories = territories.slice(0, TRACK_POLICY.MAX_TERRITORIES);

    const views = territories.map((territory) => {
      const view = store.territoryView(territory);
      if (simplified) {
        view.geometry = simplifyGeometry(
          territory.geometry,
          TRACK_POLICY.LIST_SIMPLIFY_TOLERANCE_M
        );
      }
      return view;
    });

    res.json({ territories: views, truncated });
  });

  router.get('/territories/:id', (req, res) => {
    const territory = store.getTerritory(req.params.id);
    if (!territory) {
      throw notFound('领地不存在');
    }
    res.json({ territory: store.territoryView(territory) });
  });

  router.delete('/territories/:id', asyncHandler(async (req, res) => {
    const territory = store.getTerritory(req.params.id);
    if (!territory) {
      throw notFound('领地不存在');
    }
    if (territory.userId !== req.user.id) {
      throw forbidden('只能放弃自己的领地');
    }
    store.deleteTerritory(territory.id);
    store.addLedger({
      userId: req.user.id,
      sport: territory.sport,
      event: 'abandon',
      areaM2: territory.areaM2,
      counterPartyUserId: null,
      sessionId: null,
      occurredAt: now().toISOString()
    });
    await store.save();
    res.status(204).end();
  }));

  router.get('/ledger', (req, res) => {
    const sport = req.query.sport;
    if (sport !== undefined && !isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const limit = parseLimit(req.query.limit, 100, 500);
    const entries = store.listLedger(req.user.id, {
      sport: sport ?? null,
      limit
    }).map((entry) => store.ledgerView(entry));
    res.json({ entries });
  });

  router.get('/leaderboard', (req, res) => {
    const { sport, scope, city } = req.query;
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    if (scope !== 'city' && scope !== 'national') {
      throw badRequest('scope 必须是 city 或 national');
    }
    let cityName = null;
    if (city !== undefined) {
      if (typeof city !== 'string' || city.trim().length === 0 || city.length > 32) {
        throw badRequest('city 必须是 1–32 个字符');
      }
      cityName = city.trim();
    }
    res.json(buildLeaderboard(store, {
      sport,
      scope,
      city: cityName,
      currentUser: req.user
    }));
  });

  router.get('/notifications', (req, res) => {
    const limit = parseLimit(req.query.limit, 100, 500);
    res.json({
      notifications: store.listNotifications(req.user.id, limit)
        .map((item) => store.notificationView(item)),
      unread: store.unreadNotificationCount(req.user.id)
    });
  });

  router.post('/notifications/:id/read', asyncHandler(async (req, res) => {
    const notification = store.getNotification(req.params.id);
    if (!notification) {
      throw notFound('通知不存在');
    }
    if (notification.userId !== req.user.id) {
      throw forbidden('只能操作自己的通知');
    }
    store.markNotificationRead(notification.id);
    await store.save();
    res.status(204).end();
  }));

  app.use('/v1', router);
  app.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  app.use((req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: '接口不存在' }
    });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({
        error: { code: error.code, message: error.message }
      });
      return;
    }
    if (error && error.type === 'entity.parse.failed') {
      res.status(400).json({
        error: { code: 'INVALID_ARGUMENT', message: 'JSON 格式错误' }
      });
      return;
    }
    if (error && error.type === 'entity.too.large') {
      res.status(400).json({
        error: { code: 'INVALID_ARGUMENT', message: '请求体过大' }
      });
      return;
    }
    console.error('[unhandled]', error);
    res.status(500).json({
      error: { code: 'INTERNAL', message: '服务器内部错误' }
    });
  });

  return app;
}
