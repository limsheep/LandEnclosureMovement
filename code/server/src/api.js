/**
 * /v1 Express 路由与错误码。
 *
 * 传输字段严格按 /code/API.md。所有错误响应固定为
 * { error: { code, message } }。
 */

import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { adminHtml } from './admin-ui.js';
import { importAvatarFromUrl, magicMatches as avatarMagicMatches } from './avatar-import.js';
import { versionInfo } from './version.js';
import { TRACK_POLICY, isSport } from './config.js';
import { ApiError, badRequest, conflict, forbidden, notFound, unauthorized } from './errors.js';
import { createHuaweiAuth, huaweiConfigFromEnv } from './huawei.js';
import { appendPointBatch } from './points.js';
import { withLock } from './mutex.js';
import { withPgAdvisoryLock } from './pg-lock.js';
import { buildLeaderboard, cityForUser, cityForUserSport } from './leaderboard.js';
import { finishSession } from './settlement.js';
import { buildPassport } from './passport.js';
import { seasonWindow } from './season.js';
import { buildCityStamps } from './city-stamps.js';
import { buildCityWeekly } from './city-weekly.js';
import { buildBounties } from './bounties.js';
import { buildOpponents } from './opponents.js';
import {
  activatePaid,
  cancelSubscription,
  claimInkTask,
  entitlementView,
  inkView,
  listOrders,
  memberRecord,
  memberView,
  parseIdempotencyKey,
  redeemInk,
  resumeSubscription
} from './membership.js';
import {
  cityForUserPg, layerSummariesPg, leaderboardCityPg, leaderboardNationalPg, listLedgerPg, listNotificationsPg, listSessionsPg,
  passportPg, seasonLeaderboardPg,
  listTerritoriesPg, pgReadEnabled, sessionDetailPg, unreadNotificationCountPg
} from './pg-read.js';
import { emblemById } from './emblems.js';
import { publicUser, sessionPreview, sessionSummary } from './store.js';
import { bboxOfGeometry, simplifyGeometry } from './geo.js';
import { buildXlsx } from './xlsx.js';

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

const FEEDBACK_TYPES = ['issue', 'suggestion'];
const FEEDBACK_CATEGORIES = ['login', 'location', 'map', 'settlement', 'record',
  'performance', 'account', 'other'];
/** 反馈截图：最多 3 张，单张解码后不超过 2 MB。 */
const FEEDBACK_MAX_IMAGES = 3;
const FEEDBACK_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
/**
 * 反馈限流：同一用户每小时最多 30 条。
 * 早期是 5 条，测试阶段反馈一多就撞墙；留个足够宽松的上限只为挡脚本刷屏。
 * 需要临时放宽时用环境变量 FEEDBACK_RATE_LIMIT（正整数），不用改代码重新发版。
 */
function positiveIntEnv(name, fallback) {
  const raw = Number(process.env[name]);
  return Number.isInteger(raw) && raw > 0 ? raw : fallback;
}
const FEEDBACK_RATE_LIMIT_PER_HOUR = positiveIntEnv('FEEDBACK_RATE_LIMIT', 30);

const FEEDBACK_STATUS_LABEL = Object.freeze({
  new: '新反馈',
  in_progress: '处理中',
  resolved: '已解决',
  closed: '已关闭'
});
const FEEDBACK_TYPE_LABEL = Object.freeze({ issue: '问题', suggestion: '建议' });
const FEEDBACK_CATEGORY_LABEL = Object.freeze({
  login: '登录',
  location: '定位',
  map: '地图',
  settlement: '结算',
  record: '记录',
  performance: '性能',
  account: '账号',
  other: '其他'
});

/** 导出用的时间：统一按北京时间写到单元格里，避免运营看到 UTC 时间对不上。 */
function shanghaiTimeText(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return String(iso ?? '');
  }
  return date.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' });
}

function shanghaiStamp(now = new Date()) {
  return now.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
    .replace(' ', '-')
    .replaceAll(':', '');
}

/**
 * 后台改反馈时接受的字段：状态、公开答复、内部备注。
 * 单条 PATCH 与批量接口共用，避免两边规则漂移。
 */
function feedbackPatchFromBody(body) {
  const patch = {};
  if (body.status !== undefined) {
    if (!['new', 'in_progress', 'resolved', 'closed'].includes(body.status)) {
      throw badRequest('status 必须是 new / in_progress / resolved / closed');
    }
    patch.status = body.status;
  }
  if (body.reply !== undefined) {
    if (typeof body.reply !== 'string' || body.reply.length > 2000) {
      throw badRequest('reply 必须是不超过 2000 字的字符串');
    }
    patch.reply = body.reply.trim();
  }
  if (body.adminNote !== undefined) {
    if (typeof body.adminNote !== 'string' || body.adminNote.length > 4000) {
      throw badRequest('adminNote 必须是不超过 4000 字的字符串');
    }
    patch.adminNote = body.adminNote.trim();
  }
  if (Object.keys(patch).length === 0) {
    throw badRequest('没有可更新的字段');
  }
  return patch;
}

const FEEDBACK_EXPORT_HEADERS = ['提交时间', '类型', '分类', '状态', '昵称', '用户ID', '联系方式',
  '内容', '截图数', 'App 版本', '平台', '机型', '系统', '管理员备注', '回复', '反馈ID'];
const FEEDBACK_EXPORT_WIDTHS = [19, 8, 8, 9, 14, 38, 22, 60, 8, 11, 12, 18, 16, 24, 30, 38];

function feedbackExportRows(items) {
  return items.map((item) => [
    shanghaiTimeText(item.createdAt),
    FEEDBACK_TYPE_LABEL[item.type] ?? String(item.type ?? ''),
    FEEDBACK_CATEGORY_LABEL[item.category] ?? String(item.category ?? ''),
    FEEDBACK_STATUS_LABEL[item.status] ?? String(item.status ?? ''),
    String(item.nicknameSnapshot ?? ''),
    String(item.userId ?? ''),
    String(item.contact ?? ''),
    String(item.content ?? ''),
    Array.isArray(item.images) ? item.images.length : 0,
    String(item.appVersion ?? ''),
    String(item.platform ?? ''),
    String(item.deviceModel ?? ''),
    String(item.osVersion ?? ''),
    String(item.adminNote ?? ''),
    String(item.reply ?? ''),
    String(item.id ?? '')
  ]);
}

function feedbackPlatformFilter(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }
  const lowered = value.toLowerCase();
  if (lowered === 'harmony' || lowered === 'harmonyos' || lowered === '鸿蒙') {
    return 'harmony';
  }
  if (lowered === 'android' || lowered === '安卓') {
    return 'android';
  }
  throw badRequest('platform 只能是 harmony 或 android');
}

const FEEDBACK_PLATFORM_LABEL = Object.freeze({ harmony: '鸿蒙', android: '安卓' });

function feedbackSummaryRows({ items, total, filter }) {
  const countBy = (key) => {
    const map = new Map();
    for (const item of items) {
      const value = String(item[key] ?? '');
      map.set(value, (map.get(value) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  };
  const rows = [
    ['项目', '值'],
    ['导出时间', shanghaiTimeText(new Date().toISOString())],
    ['筛选状态', filter.status === null ? '全部' : (FEEDBACK_STATUS_LABEL[filter.status] ?? filter.status)],
    ['筛选类型', filter.type === null ? '全部' : (FEEDBACK_TYPE_LABEL[filter.type] ?? filter.type)],
    ['搜索词', filter.q.length > 0 ? filter.q : '（无）'],
    ['条数', total],
    ['平台', filter.platform === null ? '全部'
      : (FEEDBACK_PLATFORM_LABEL[filter.platform] ?? filter.platform)]
  ];
  for (const [status, count] of countBy('status')) {
    rows.push([`状态 · ${FEEDBACK_STATUS_LABEL[status] ?? status}`, count]);
  }
  for (const [type, count] of countBy('type')) {
    rows.push([`类型 · ${FEEDBACK_TYPE_LABEL[type] ?? type}`, count]);
  }
  return rows;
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

export function createApp({ store, allowDevAuth = false, now = () => new Date(),
  huaweiAuth = null, adminToken = '' }) {
  const app = express();
  const effectiveAdminToken = String(adminToken ?? '').trim();
  const settleAttempts = new Map();
  const verifier = huaweiAuth ?? createHuaweiAuth(huaweiConfigFromEnv());
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));
  // H5Pro / Android WebView 直接调用 API 时需要 CORS；接口用 Bearer token，不依赖 cookie。
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,Idempotency-Key');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const router = express.Router();

  router.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  router.get('/version', (req, res) => {
    res.json(versionInfo());
  });

  router.get('/admin/ui', (req, res) => {
    res.set('cache-control', 'no-store');
    res.type('html').send(adminHtml());
  });

  const adminOnly = (req, res, next) => {
    if (effectiveAdminToken.length === 0) {
      next(notFound('反馈后台未开启'));
      return;
    }
    const supplied = req.get('x-admin-token') ?? '';
    const expected = Buffer.from(effectiveAdminToken);
    const actual = Buffer.from(supplied);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      next(unauthorized('管理员令牌无效'));
      return;
    }
    next();
  };

  router.use('/admin', adminOnly);

  router.get('/admin/stats', (req, res) => {
    res.json(store.feedbackStats());
  });

  router.get('/admin/feedback', (req, res) => {
    const status = typeof req.query.status === 'string' && req.query.status.length > 0
      ? req.query.status : null;
    const type = typeof req.query.type === 'string' && req.query.type.length > 0
      ? req.query.type : null;
    const platform = feedbackPlatformFilter(req.query.platform);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const result = store.listFeedback({ status, type, platform, q, limit, offset });
    res.json({
      total: result.total,
      items: result.items.map((item) => {
        const copy = { ...item };
        delete copy.logText;
        return copy;
      })
    });
  });

  /**
   * 一键导出 Excel：把当前筛选条件下的反馈导成 xlsx（明细 + 统计两张表）。
   * 和列表接口共用同一套筛选参数，运营看到什么就导出什么；导出不翻页，最多 2 万条。
   */
  router.get('/admin/feedback/export.xlsx', (req, res) => {
    const status = typeof req.query.status === 'string' && req.query.status.length > 0
      ? req.query.status : null;
    const type = typeof req.query.type === 'string' && req.query.type.length > 0
      ? req.query.type : null;
    const platform = feedbackPlatformFilter(req.query.platform);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limit = Math.min(20000, Math.max(1, Number(req.query.limit) || 20000));
    const result = store.listFeedback({ status, type, platform, q, limit, offset: 0 });
    const workbook = buildXlsx({
      sheets: [
        {
          name: '反馈明细',
          rows: [FEEDBACK_EXPORT_HEADERS, ...feedbackExportRows(result.items)],
          widths: FEEDBACK_EXPORT_WIDTHS
        },
        {
          name: '统计',
          rows: feedbackSummaryRows({ items: result.items, total: result.total, filter: {
            status, type, platform, q
          } }),
          widths: [24, 40]
        }
      ]
    });
    const stamp = shanghaiStamp(now());
    const filename = `反馈-${stamp}.xlsx`;
    res.setHeader('Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',
      `attachment; filename="feedback-${stamp.replaceAll(':', '')}.xlsx"; ` +
      `filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(workbook);
  });

  router.post('/admin/feedback/batch', asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const ids = body.ids;
    if (!Array.isArray(ids) || ids.length === 0) {
      throw badRequest('ids 必须是非空数组');
    }
    if (ids.length > 200) {
      throw badRequest('一次最多处理 200 条');
    }
    const unique = [];
    for (const id of ids) {
      if (typeof id !== 'string' || id.length === 0) {
        throw badRequest('ids 里的每项都必须是非空字符串');
      }
      if (!unique.includes(id)) {
        unique.push(id);
      }
    }
    const patch = feedbackPatchFromBody(body);
    const missing = [];
    let updated = 0;
    for (const id of unique) {
      const item = store.updateFeedback(id, patch);
      if (item === null) {
        missing.push(id);
        continue;
      }
      updated += 1;
    }
    if (updated > 0) {
      await store.save();
    }
    res.json({ updated, missing });
  }));

  router.get('/admin/feedback/:id', (req, res) => {
    const item = store.getFeedback(req.params.id);
    if (item === null) {
      throw notFound('反馈不存在');
    }
    res.json({ feedback: item });
  });

  /**
   * 反馈截图：只有持有管理员令牌才能看（截图里可能有个人信息）。
   * 路径里带反馈 id 与序号，文件名由服务端生成，不接受客户端传文件名。
   */
  router.get('/admin/feedback/:id/image/:index', (req, res) => {
    const item = store.getFeedback(req.params.id);
    if (item === null) {
      throw notFound('反馈不存在');
    }
    const images = Array.isArray(item.images) ? item.images : [];
    const index = Number(req.params.index);
    if (!Number.isInteger(index) || index < 0 || index >= images.length) {
      throw notFound('截图不存在');
    }
    const image = images[index];
    const file = store.feedbackImagePath(String(image.name));
    if (file === null) {
      throw notFound('截图文件已丢失');
    }
    const ext = image.ext === 'png' ? 'png' : (image.ext === 'webp' ? 'webp' : 'jpg');
    res.type(ext === 'jpg' ? 'image/jpeg' : `image/${ext}`);
    res.sendFile(file);
  });

  router.delete('/admin/feedback/:id', asyncHandler(async (req, res) => {
    const removed = store.deleteFeedback(req.params.id);
    if (removed === null) {
      throw notFound('反馈不存在');
    }
    await store.save();
    res.status(204).end();
  }));

  /**
   * 批量处理：多选后一次改状态、写同一条答复或内部备注。
   * 只保存一次，避免几十条反馈逐个落盘；找不到的 id 不报错，回在 missing 里。
   */
  router.patch('/admin/feedback/:id', asyncHandler(async (req, res) => {
    const patch = feedbackPatchFromBody(req.body ?? {});
    const item = store.updateFeedback(req.params.id, patch);
    if (item === null) {
      throw notFound('反馈不存在');
    }
    await store.save();
    res.json({ feedback: item });
  }));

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
    if (typeof body.code !== 'string' && body.code !== undefined && body.code !== null) {
      throw badRequest('code 必须是字符串');
    }
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (code.length === 0 &&
      !(typeof body.idToken === 'string' && body.idToken.trim().length > 0)) {
      throw badRequest('code 与 idToken 至少需要一个');
    }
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
    const codeVerifier = typeof body.codeVerifier === 'string' ? body.codeVerifier.trim() : '';
    if (codeVerifier.length > 0 && (codeVerifier.length < 43 || codeVerifier.length > 128)) {
      throw badRequest('codeVerifier 长度应为 43-128');
    }
    const identity = await verifier.authenticate({
      code,
      codeVerifier,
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
        avatarUrl: null
      });
    }
    if (user.avatarUrl === null || user.avatarUrl === undefined) {
      // 端上传来的可能只是本机 content:// 或临时链接，别的端加载不到；
      // 能抓回来说明是可用图片，落到我们自己的头像目录再对外。
      const imported = await importAvatarFromUrl({
        store,
        userId: user.id,
        url: body.avatarUrl,
        publicBase: publicAvatarBase(req)
      });
      if (imported) {
        user = store.updateUser(user.id, { avatarUrl: imported }) ?? user;
      }
    }
    const token = store.createToken(user.id);
    await store.save();
    res.json({ token, user: publicUser(user) });
  }));

  // 网页 OAuth 回调（没有 HMS Core 的设备走浏览器授权）。浏览器把 code 带回来，
  // 服务端换到身份后签发自有 token，再用一个 HTML 页面深链回 App。
  router.get('/auth/huawei/callback', async (req, res) => {
    const config = huaweiConfigFromEnv();
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const appCallback = (process.env.HUAWEI_APP_CALLBACK || '').trim() ||
      `com.huawei.apps.${config.clientId}:/oauth2redirect`;
    const fail = (message) => {
      res.status(400).type('html').send(webCallbackPage({
        ok: false,
        title: '登录没有完成',
        message,
        deepLink: ''
      }));
    };
    if (code.length === 0) {
      const reason = typeof req.query.error_description === 'string' && req.query.error_description.length > 0
        ? req.query.error_description
        : '授权被取消，或华为账号没有返回授权码。';
      fail(reason);
      return;
    }
    try {
      const identity = await verifier.authenticate({ code, idToken: '' });
      if (typeof identity.openId !== 'string' || identity.openId.length === 0) {
        fail('华为账号校验没有通过。');
        return;
      }
      let user = store.findUserByOpenId(identity.openId);
      if (!user) {
        user = store.createUser({
          openId: identity.openId,
          nickname: defaultNickname('华友'),
          avatarUrl: null
        });
      }
      const token = store.createToken(user.id);
      await store.save();
      const query = new URLSearchParams({ token });
      if (state.length > 0) {
        query.set('state', state);
      }
      const deepLink = `${appCallback}?${query.toString()}`;
      res.type('html').send(webCallbackPage({
        ok: true,
        title: '登录成功',
        message: '正在返回圈地运动，如果没有自动跳转，点下面的按钮。',
        deepLink
      }));
    } catch (error) {
      const message = error instanceof ApiError ? error.message : '华为账号校验没有通过。';
      fail(message);
    }
  });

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

  router.get('/me', asyncHandler(async (req, res) => {
    let layers = store.layerSummaries(req.user.id);
    if (process.env.PG_READ_ME === '1') {
      try {
        const pgLayers = await layerSummariesPg(req.user.id);
        if (pgLayers !== null) {
          layers = pgLayers;
        }
      } catch (error) {
        console.error('[pg-read] me layers failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    let city = cityForUser(store, req.user.id);
    if (process.env.PG_READ_CITY === '1') {
      try {
        const pgCity = await cityForUserPg(req.user.id);
        if (pgCity !== null) {
          city = pgCity;
        }
      } catch (error) {
        console.error('[pg-read] city failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    res.json({
      user: publicUser(req.user),
      layers,
      city
    });
  }));

  router.get('/member', asyncHandler(async (req, res) => {
    const { changed } = memberRecord(store.db, req.user.id);
    if (changed) {
      await store.save();
    }
    res.json(memberView(store.db, req.user.id));
  }));

  // 仅本地联调：在没有华为 IAP 商品配置时模拟支付成功，验证权益闭环。
  router.post('/member/dev/activate', asyncHandler(async (req, res) => {
    if (!allowDevAuth) {
      throw notFound('开发支付未开启');
    }
    const body = req.body ?? {};
    const plan = body.plan === 'yearly' ? 'yearly' : 'monthly';
    const promo = body.plan === 'promo';
    activatePaid(store.db, req.user.id, {
      plan,
      source: 'dev',
      amountFen: promo ? 100 : (plan === 'yearly' ? 3000 : 300),
      promo
    });
    await store.save();
    res.json(memberView(store.db, req.user.id));
  }));

  router.get('/member/orders', (req, res) => {
    res.json({ orders: listOrders(store.db, req.user.id) });
  });

  router.get('/member/ink', (req, res) => {
    res.json({ ink: inkView(store.db, req.user.id) });
  });

  router.post('/member/ink/claim', asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const idempotencyKey = parseIdempotencyKey(body.idempotencyKey);
    const result = claimInkTask(store.db, req.user.id, {
      taskKey: body.taskKey,
      idempotencyKey
    });
    await store.save();
    res.json(result);
  }));

  router.post('/member/ink/redeem', asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const idempotencyKey = parseIdempotencyKey(body.idempotencyKey);
    const result = redeemInk(store.db, req.user.id, {
      sku: body.sku,
      idempotencyKey
    });
    await store.save();
    res.json(result);
  }));

  router.post('/member/subscription/cancel', asyncHandler(async (req, res) => {
    const member = cancelSubscription(store.db, req.user.id);
    await store.save();
    res.json({ entitlement: entitlementView(store.db, req.user.id), member });
  }));

  router.post('/member/subscription/resume', asyncHandler(async (req, res) => {
    const member = resumeSubscription(store.db, req.user.id);
    await store.save();
    res.json({ entitlement: entitlementView(store.db, req.user.id), member });
  }));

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

  router.get('/me/passport', asyncHandler(async (req, res) => {
    if (process.env.PG_READ_PASSPORT === '1') {
      try {
        const pgPassport = await passportPg(req.user.id);
        if (pgPassport !== null) {
          res.json(pgPassport);
          return;
        }
      } catch (error) {
        console.error('[pg-read] passport failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    res.json(buildPassport(store, req.user.id));
  }));

  /** 城市印章：用户当前持有的领地按城市聚合。 */
  /** 城市周报：本周各城市的领地变化与会话数。 */
  router.get('/me/city/weekly', (req, res) => {
    const window = seasonWindow(new Date());
    const changes = (store.db.changes ?? []).filter((item) => item.userId === req.user.id);
    const sessions = store.listSessionsForUser(req.user.id, 200);
    res.json(buildCityWeekly({ changes, sessions }, window));
  });
  router.get('/me/city/stamps', (req, res) => {
    const territories = store.territoriesForUser(req.user.id);
    res.json(buildCityStamps(territories));
  });
  router.get('/me/feedback', (req, res) => {
    const items = store.listFeedbackByUser(req.user.id).slice(0, 100).map((item) => ({
      id: item.id,
      type: item.type,
      category: item.category,
      content: item.content,
      status: item.status,
      reply: item.reply ?? '',
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      hasLogs: typeof item.logText === 'string' && item.logText.length > 0,
      imageCount: Array.isArray(item.images) ? item.images.length : 0
    }));
    res.json({ items });
  });

  router.get('/me/feedback/:id', (req, res) => {
    const item = store.getFeedback(req.params.id);
    if (item === null || item.userId !== req.user.id) {
      throw notFound('反馈不存在');
    }
    res.json({
      feedback: {
        id: item.id,
        type: item.type,
        category: item.category,
        content: item.content,
        status: item.status,
        reply: item.reply ?? '',
        history: Array.isArray(item.history) ? item.history : [],
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        appVersion: item.appVersion,
        versionCode: item.versionCode,
        hasLogs: typeof item.logText === 'string' && item.logText.length > 0,
        imageCount: Array.isArray(item.images) ? item.images.length : 0
      }
    });
  });

  router.post('/feedback', asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    if (!FEEDBACK_TYPES.includes(body.type)) {
      throw badRequest('type 必须是 issue / suggestion');
    }
    const category = body.category === undefined ? 'other' : body.category;
    if (!FEEDBACK_CATEGORIES.includes(category)) {
      throw badRequest('category 不在允许范围内');
    }
    if (typeof body.content !== 'string') {
      throw badRequest('content 不能为空');
    }
    const content = body.content.trim();
    if (content.length < 5 || content.length > 2000) {
      throw badRequest('反馈内容需要 5–2000 个字符');
    }
    const contact = body.contact === undefined || body.contact === null
      ? '' : String(body.contact).trim();
    if (contact.length > 200) {
      throw badRequest('联系方式不能超过 200 个字符');
    }
    const logText = body.logText === undefined || body.logText === null
      ? '' : String(body.logText);
    if (logText.length > 65536) {
      throw badRequest('日志不能超过 64 KB');
    }
    const appVersion = body.appVersion === undefined || body.appVersion === null
      ? '' : String(body.appVersion).slice(0, 40);
    const platform = body.platform === undefined || body.platform === null
      ? '' : String(body.platform).slice(0, 40);
    const deviceModel = body.deviceModel === undefined || body.deviceModel === null
      ? '' : String(body.deviceModel).slice(0, 120);
    const osVersion = body.osVersion === undefined || body.osVersion === null
      ? '' : String(body.osVersion).slice(0, 120);
    const versionCode = Number.isInteger(body.versionCode) ? body.versionCode : 0;

    const since = Date.now() - 60 * 60 * 1000;
    if (store.feedbackCountSince(req.user.id, since) >= FEEDBACK_RATE_LIMIT_PER_HOUR) {
      throw new ApiError(429, 'FEEDBACK_RATE_LIMIT',
        '这一小时已经发了 ' + FEEDBACK_RATE_LIMIT_PER_HOUR + ' 条反馈，歇一会儿再发');
    }

    // 截图先解码校验，全部合法再落盘；任何一张不合法就整条拒掉，避免半条脏数据。
    const rawImages = body.images === undefined || body.images === null ? [] : body.images;
    if (!Array.isArray(rawImages)) {
      throw badRequest('images 必须是数组');
    }
    if (rawImages.length > FEEDBACK_MAX_IMAGES) {
      throw badRequest('截图最多 ' + FEEDBACK_MAX_IMAGES + ' 张');
    }
    const decodedImages = [];
    for (const rawImage of rawImages) {
      const mimeType = typeof rawImage?.mimeType === 'string' ? rawImage.mimeType : '';
      const ext = AVATAR_EXT[mimeType];
      if (!ext) {
        throw badRequest('截图只支持 jpg / png / webp');
      }
      const data = typeof rawImage?.data === 'string' ? rawImage.data : '';
      if (data.length === 0) {
        throw badRequest('截图内容为空');
      }
      let buffer;
      try {
        buffer = Buffer.from(data, 'base64');
      } catch (error) {
        throw badRequest('截图内容无法识别');
      }
      if (buffer.length === 0) {
        throw badRequest('截图内容为空');
      }
      if (buffer.length > FEEDBACK_IMAGE_MAX_BYTES) {
        throw badRequest('单张截图不能超过 2 MB');
      }
      if (!avatarMagicMatches(buffer, ext)) {
        throw badRequest('截图格式与内容不一致');
      }
      decodedImages.push({ buffer, ext });
    }

    const feedback = store.createFeedback({
      userId: req.user.id,
      nickname: req.user.nickname,
      type: body.type,
      category,
      content,
      contact,
      appVersion,
      versionCode,
      platform,
      deviceModel,
      osVersion,
      logText
    });
    const images = [];
    for (let index = 0; index < decodedImages.length; index++) {
      const item = decodedImages[index];
      const name = store.saveFeedbackImage(feedback.id, index, item.buffer, item.ext);
      images.push({ name, ext: item.ext, size: item.buffer.length });
    }
    if (images.length > 0) {
      store.updateFeedback(feedback.id, { images });
      feedback.updatedAt = feedback.createdAt;
    }
    await store.save();
    res.json({
      feedback: {
        id: feedback.id,
        status: feedback.status,
        createdAt: feedback.createdAt,
        imageCount: images.length
      }
    });
  }));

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
    const active = store.activeSessionForUser(req.user.id);
    if (active) {
      // 杀进程 / 没电会让服务端永远留着一场 active：不清理的话之后每次开始运动
      // 都会 409，结算一直停在「正在确认领地」。超过 STALE_ACTIVE_MS 就按放弃处理。
      const startedMs = Date.parse(active.startedAt);
      const stale = Number.isFinite(startedMs) &&
        Date.now() - startedMs > TRACK_POLICY.STALE_ACTIVE_MS;
      if (!stale) {
        throw conflict('SESSION_ACTIVE', '还有一次运动没有结束');
      }
      store.discardSession(active.id, '这场运动很久没有结束，已按放弃处理');
    }
    const session = store.createSession({
      userId: req.user.id,
      sport: body.sport,
      startedAt: now().toISOString()
    });
    await store.save();
    res.json({ session: sessionSummary(session) });
  }));

  router.get('/sessions', asyncHandler(async (req, res) => {
    const limit = parseLimit(req.query.limit, 50, 200);
    const before = typeof req.query.before === 'string' && req.query.before.length > 0
      ? req.query.before : null;
    if (before !== null && !Number.isFinite(Date.parse(before))) {
      throw badRequest('before 必须是 ISO 8601 时间');
    }
    const sport = req.query.sport === undefined || req.query.sport === ''
      ? null : req.query.sport;
    if (sport !== null && !isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    if (process.env.PG_READ_SESSIONS === '1') {
      try {
        const pgPage = await listSessionsPg(req.user.id, limit, before, sport);
        if (pgPage !== null) {
          res.json(pgPage);
          return;
        }
      } catch (error) {
        console.error('[pg-read] sessions failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    // 多取一条判断是否还有下一页；客户端用 nextBefore 继续翻。
    const page = store.listSessionsForUser(req.user.id, limit + 1, before, sport);
    const hasMore = page.length > limit;
    const sessions = page.slice(0, limit).map((session) => ({
      ...sessionSummary(session),
      // 轨迹预览：换机后本机没有点列，列表缩略图靠它。
      preview: sessionPreview(session.points)
    }));
    res.json({
      sessions,
      hasMore,
      nextBefore: sessions.length > 0 ? sessions[sessions.length - 1].startedAt : null
    });
  }));

  router.get('/sessions/:id', asyncHandler(async (req, res) => {
    if (process.env.PG_READ_SESSIONS === '1') {
      try {
        const pgDetail = await sessionDetailPg(req.params.id, req.user.id);
        if (pgDetail !== null) {
          res.json({
            session: pgDetail.session,
            points: pgDetail.points.map(pointView)
          });
          return;
        }
      } catch (error) {
        console.error('[pg-read] session detail failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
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
  }));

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
    // P0 限流：单账号 6 次/小时、10 次/24 小时；幂等重放不计入。
    const terminal = session.status === 'finished' && session.finish;
    if (!terminal) {
      const nowMs = Date.now();
      const attempts = (settleAttempts.get(req.user.id) ?? [])
        .filter((time) => nowMs - time <= 24 * 60 * 60 * 1000);
      if (attempts.filter((time) => nowMs - time <= 60 * 60 * 1000).length >= 6 ||
        attempts.length >= 10) {
        throw new ApiError(429, 'SETTLE_RATE_LIMIT', '结算太频繁，请稍后再试');
      }
      attempts.push(nowMs);
      settleAttempts.set(req.user.id, attempts);
    }

    const body = req.body ?? {};
    const startedAt = Date.now();
    let response;
    try {
      response = await withLock(`sport:${session.sport}`, () =>
        withPgAdvisoryLock(`land-enclosure:sport:${session.sport}`, () =>
          finishSession({ store, user: req.user, sessionId: session.id, body, now: now() })
        )
      );
    } catch (error) {
      // 4xx 说明这次送来的轨迹本身有问题：同一份 payload 再试也不会成，
      // 留着 status=active 会堵死之后所有运动（结算永远停在「正在确认领地」）。
      // 429 是限流，过一会儿还能成，保留会话。
      const permanent = error instanceof ApiError && error.status >= 400 && error.status < 500 &&
        error.code !== 'SETTLE_RATE_LIMIT' && session.status === 'active';
      if (permanent) {
        store.discardSession(session.id, error.message);
        await store.save();
      }
      throw error;
    }
    const elapsed = Date.now() - startedAt;
    console.log(`[settle] ${session.id} points=${session.points.length} ms=${elapsed}` +
      (elapsed > 1000 ? ' SLOW' : ''));
    // 落印面板要用：本次影响到的领地数 + 结算后的赛季分与名次。
    const affectedTerritoryCount = (response.victimChanges?.length ?? 0) +
      (response.deleteIds?.length ?? 0);
    const season = seasonWindow(new Date());
    const scoreRow = store.seasonScore(req.user.id, session.sport, season.weekId);
    const scoreList = store.listSeasonScores(season.weekId, session.sport);
    const myPoints = scoreRow === null ? 0 : (scoreRow.points ?? 0);
    const rank = scoreList.filter((item) => (item.points ?? 0) > myPoints).length + 1;
    res.json({
      ...response,
      affectedTerritoryCount,
      seasonPoints: myPoints,
      seasonRank: rank,
      seasonTotal: scoreList.length
    });
  }));

  router.get('/territories', asyncHandler(async (req, res) => {
    const { sport } = req.query;
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const bbox = parseBbox(req.query.bbox);
    const zoom = parseZoom(req.query.zoom);
    const simplified = zoom < TRACK_POLICY.SIMPLIFY_ZOOM;

    if (pgReadEnabled()) {
      try {
        const pgResult = await listTerritoriesPg(sport, bbox, zoom);
        if (pgResult !== null) {
          res.json(pgResult);
          return;
        }
      } catch (error) {
        console.error('[pg-read] territories failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }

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
  }));

  router.get('/me/lost', (req, res) => {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const items = store.listNotifications(req.user.id, 500)
      .filter((item) => item.event === 'whole_lost' || item.event === 'partial_lost')
      .filter((item) => item.reclaimed !== true)
      .filter((item) => Date.parse(item.occurredAt) >= cutoff)
      .map((item) => ({
        ...store.notificationView(item),
        daysLeft: Math.max(0, Math.ceil(
          (Date.parse(item.occurredAt) + 7 * 24 * 60 * 60 * 1000 - Date.now()) /
          (24 * 60 * 60 * 1000)))
      }));
    res.json({ items });
  });

  router.get('/changes', (req, res) => {
    const { sport } = req.query;
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const days = Math.max(1, Math.min(7, Number(req.query.days ?? 7)));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const items = store.listChanges(sport, since, 300).map((item) => ({
      id: item.id,
      type: item.type,
      areaM2: item.areaM2,
      bbox: item.bbox,
      at: item.at,
      user: publicUser(store.getUser(item.userId))
    }));
    res.json({ sport, since, items });
  });

  router.get('/opponents', (req, res) => {
    const { sport } = req.query;
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const bbox = parseBbox(req.query.bbox);
    res.json({ sport, ...buildOpponents(store, req.user, sport, bbox) });
  });

  router.get('/territories/:id', (req, res) => {
    const territory = store.getTerritory(req.params.id);
    if (!territory) {
      throw notFound('领地不存在');
    }
    res.json({ territory: store.territoryView(territory) });
  });

  router.post('/territories/:id/emblem', (req, res) => {
    const territory = store.getTerritory(req.params.id);
    if (!territory) {
      throw notFound('领地不存在');
    }
    if (territory.userId !== req.user.id) {
      throw forbidden('只能给自己的领地换徽记');
    }
    const emblemId = req.body?.emblem;
    if (typeof emblemId !== 'string') {
      throw badRequest('emblem 必须是字符串');
    }
    if (emblemId.length === 0) {
      const updated = store.updateTerritory(territory.id, {
        emblem: '',
        revision: (territory.revision ?? 1) + 1,
        updatedAt: new Date().toISOString()
      });
      res.json({ territory: store.territoryView(updated) });
      return;
    }
    const emblem = emblemById(emblemId);
    if (emblem === null) {
      throw badRequest('未知的徽记');
    }
    const earned = buildPassport(store, req.user.id).earnedCount;
    if (earned < emblem.threshold) {
      throw new ApiError(403, 'EMBLEM_LOCKED', '印章不足，徽记尚未解锁');
    }
    const nowIso = new Date().toISOString();
    const events = Array.isArray(territory.lineageEvents) ? territory.lineageEvents.slice() : [];
    events.push({
      at: nowIso,
      type: 'emblem_changed',
      from: territory.emblem ?? '',
      to: emblem.id,
      userId: req.user.id
    });
    const updated = store.updateTerritory(territory.id, {
      emblem: emblem.id,
      revision: (territory.revision ?? 1) + 1,
      lineageEvents: events,
      updatedAt: nowIso
    });
    res.json({ territory: store.territoryView(updated) });
  });

  router.post('/territories/:id/name', (req, res) => {
    const territory = store.getTerritory(req.params.id);
    if (!territory) {
      throw notFound('领地不存在');
    }
    if (territory.userId !== req.user.id) {
      throw forbidden('只能给自己的领地命名');
    }
    const raw = req.body?.name;
    if (typeof raw !== 'string') {
      throw badRequest('name 必须是字符串');
    }
    const name = raw.trim();
    const length = Array.from(name).length;
    if (length < 2 || length > 8) {
      throw badRequest('领地名需要 2–8 个字符');
    }
    if (name === (territory.name ?? '')) {
      res.json({ territory: store.territoryView(territory) });
      return;
    }
    const now = Date.now();
    if (territory.renamedAt) {
      const last = Date.parse(territory.renamedAt);
      if (Number.isFinite(last) && now - last < TRACK_POLICY.TERRITORY_RENAME_COOLDOWN_MS) {
        throw new ApiError(429, 'RENAME_COOLDOWN', '领地改名冷却中，7 天后可再改');
      }
    }
    const nowIso = new Date(now).toISOString();
    const events = Array.isArray(territory.lineageEvents) ? territory.lineageEvents.slice() : [];
    events.push({
      at: nowIso,
      type: 'renamed',
      from: territory.name ?? '',
      to: name,
      userId: req.user.id
    });
    const updated = store.updateTerritory(territory.id, {
      name,
      renamedAt: nowIso,
      revision: (territory.revision ?? 1) + 1,
      lineageEvents: events,
      updatedAt: nowIso
    });
    res.json({ territory: store.territoryView(updated) });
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

  router.get('/ledger', asyncHandler(async (req, res) => {
    const sport = req.query.sport;
    if (sport !== undefined && !isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const limit = parseLimit(req.query.limit, 100, 500);
    if (process.env.PG_READ_LEDGER === '1') {
      try {
        const pgEntries = await listLedgerPg(req.user.id, sport ?? null, limit);
        if (pgEntries !== null) {
          res.json({ entries: pgEntries.map((entry) => store.ledgerView(entry)) });
          return;
        }
      } catch (error) {
        console.error('[pg-read] ledger failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    const entries = store.listLedger(req.user.id, {
      sport: sport ?? null,
      limit
    }).map((entry) => store.ledgerView(entry));
    res.json({ entries });
  }));

  router.get('/leaderboard', asyncHandler(async (req, res) => {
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
    if (process.env.PG_READ_LEADERBOARD === '1') {
      try {
        const pgBoard = scope === 'national'
          ? await leaderboardNationalPg(sport, req.user.id)
          : await leaderboardCityPg(store, sport, cityName, req.user.id);
        if (pgBoard !== null) {
          res.json(pgBoard);
          return;
        }
      } catch (error) {
        console.error('[pg-read] leaderboard failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    res.json(buildLeaderboard(store, {
      sport,
      scope,
      city: cityName,
      currentUser: req.user
    }));
  }));

  router.get('/me/season', asyncHandler(async (req, res) => {
    const sport = req.query.sport;
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const window = seasonWindow(new Date());
    const row = store.seasonScore(req.user.id, sport, window.weekId);
    const all = store.listSeasonScores(window.weekId, sport);
    const index = all.findIndex((item) => item.userId === req.user.id);
    let city = cityForUserSport(store, req.user.id, sport);
    if (process.env.PG_READ_CITY === '1') {
      try {
        const pgCity = await cityForUserPg(req.user.id, sport);
        if (pgCity !== null) {
          city = pgCity;
        }
      } catch (error) {
        console.error('[pg-read] season city failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    const cityRows = city === null ? [] : all.filter((item) =>
      cityForUserSport(store, item.userId, sport) === city);
    const cityIndex = cityRows.findIndex((item) => item.userId === req.user.id);
    const milestones = [200, 600, 1200, 2000];
    res.json({
      sport,
      weekId: window.weekId,
      startAt: window.startAt,
      endAt: window.endAt,
      points: row?.points ?? 0,
      nationalRank: index >= 0 ? index + 1 : null,
      cityRank: cityIndex >= 0 ? cityIndex + 1 : null,
      city,
      milestones,
      claimedRewards: milestones.filter((value) =>
        store.hasSeasonReward(req.user.id, sport, window.weekId, value))
    });
  }));

  router.post('/me/season/reward', asyncHandler(async (req, res) => {
    const { sport, threshold } = req.body ?? {};
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const milestones = [200, 600, 1200, 2000];
    if (!milestones.includes(threshold)) {
      throw badRequest('threshold 必须是 200 / 600 / 1200 / 2000');
    }
    const window = seasonWindow(new Date());
    const row = store.seasonScore(req.user.id, sport, window.weekId);
    if ((row?.points ?? 0) < threshold) {
      throw new ApiError(403, 'REWARD_LOCKED', '赛季分不足，奖励尚未解锁');
    }
    if (store.hasSeasonReward(req.user.id, sport, window.weekId, threshold)) {
      return res.json({ threshold, claimed: true });
    }
    store.addSeasonReward({
      userId: req.user.id,
      sport,
      weekId: window.weekId,
      threshold
    });
    await store.save();
    res.json({ threshold, claimed: true });
  }));

  router.get('/me/bounties', asyncHandler(async (req, res) => {
    const sport = req.query.sport;
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    const window = seasonWindow(new Date());
    const bounties = buildBounties(store, req.user.id, sport, window.dayKey);
    let awarded = 0;
    for (const bounty of bounties) {
      if (!bounty.completed) {
        continue;
      }
      if (store.hasBountyAward(req.user.id, sport, window.dayKey, bounty.id)) {
        continue;
      }
      store.addBountyAward({
        userId: req.user.id,
        sport,
        dayKey: window.dayKey,
        bountyId: bounty.id
      });
      store.addSeasonPoints({
        userId: req.user.id,
        sport,
        weekId: window.weekId,
        dayKey: window.dayKey,
        points: bounty.points
      });
      awarded += bounty.points;
    }
    if (awarded > 0) {
      await store.save();
    }
    res.json({
      sport,
      dayKey: window.dayKey,
      awarded,
      bounties
    });
  }));

  router.get('/season/leaderboard', asyncHandler(async (req, res) => {
    const { sport, scope } = req.query;
    if (!isSport(sport)) {
      throw badRequest('sport 必须是 run / ride / walk');
    }
    if (scope !== 'city' && scope !== 'national') {
      throw badRequest('scope 必须是 city 或 national');
    }
    const window = seasonWindow(new Date());
    if (process.env.PG_READ_SEASON === '1') {
      try {
        const pgBoard = await seasonLeaderboardPg(
          store, sport, scope, window.weekId, req.user.id
        );
        if (pgBoard !== null) {
          res.json({ ...pgBoard, startAt: window.startAt, endAt: window.endAt });
          return;
        }
      } catch (error) {
        console.error('[pg-read] season leaderboard failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    const userCity = cityForUserSport(store, req.user.id, sport);
    const rows = store.listSeasonScores(window.weekId, sport)
      .map((row) => ({
        row,
        user: publicUser(store.getUser(row.userId)),
        city: cityForUserSport(store, row.userId, sport)
      }))
      .filter((item) => item.user !== null)
      .filter((item) => scope === 'national' || (userCity !== null && item.city === userCity));
    const entries = rows.slice(0, 100).map((item, index) => ({
      rank: index + 1,
      points: item.row.points,
      user: item.user,
      city: item.city
    }));
    const selfIndex = rows.findIndex((item) => item.user.id === req.user.id);
    res.json({
      sport,
      scope,
      weekId: window.weekId,
      startAt: window.startAt,
      endAt: window.endAt,
      city: userCity,
      entries,
      self: selfIndex >= 0 ? {
        rank: selfIndex + 1,
        points: rows[selfIndex].row.points,
        user: rows[selfIndex].user,
        city: rows[selfIndex].city
      } : null
    });
  }));

  router.get('/notifications', asyncHandler(async (req, res) => {
    const limit = parseLimit(req.query.limit, 100, 500);
    if (process.env.PG_READ_NOTIFICATIONS === '1') {
      try {
        const items = await listNotificationsPg(req.user.id, limit);
        const unread = await unreadNotificationCountPg(req.user.id);
        if (items !== null && unread !== null) {
          res.json({
            notifications: items.map((item) => store.notificationView(item)),
            unread
          });
          return;
        }
      } catch (error) {
        console.error('[pg-read] notifications failed, fallback JSON: ' +
          String(error?.message ?? error));
      }
    }
    res.json({
      notifications: store.listNotifications(req.user.id, limit)
        .map((item) => store.notificationView(item)),
      unread: store.unreadNotificationCount(req.user.id)
    });
  }));

  router.post('/notifications/read-all', asyncHandler(async (req, res) => {
    const read = store.markAllNotificationsRead(req.user.id);
    await store.save();
    res.json({ read, unread: 0 });
  }));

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

/** 网页登录回调的落地页：成功时自动深链回 App，失败时只展示原因。 */
function webCallbackPage({ ok, title, message, deepLink }) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeLink = escapeHtml(deepLink);
  const refresh = ok && deepLink.length > 0
    ? `<meta http-equiv="refresh" content="0;url=${safeLink}">`
    : '';
  const action = ok && deepLink.length > 0
    ? `<a class="button" href="${safeLink}">打开圈地运动</a>`
    : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${refresh}
<title>${safeTitle} · 圈地运动</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: #F4F1EA; color: #17211B;
    font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; }
  .card { width: min(86vw, 380px); padding: 32px 24px; border-radius: 24px;
    background: #FBF8F2; box-shadow: 0 12px 40px rgba(23, 33, 27, 0.12); text-align: center; }
  .mark { width: 64px; height: 64px; margin: 0 auto 20px; border-radius: 50%;
    background: ${ok ? '#E23D2B' : '#B42318'}; position: relative; }
  .mark::after { content: ""; position: absolute; inset: 18px; border-radius: 50%; background: #FBF8F2; }
  h1 { font-size: 22px; margin: 0 0 10px; }
  p { font-size: 14px; line-height: 1.6; color: #5E6A62; margin: 0 0 22px; }
  .button { display: inline-block; padding: 12px 28px; border-radius: 999px;
    background: #8F6A24; color: #fff; text-decoration: none; font-size: 15px; }
</style>
</head>
<body>
  <main class="card">
    <div class="mark"></div>
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    ${action}
  </main>
</body>
</html>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
