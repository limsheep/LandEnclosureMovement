/**
 * 3.0 会员与墨水域。
 *
 * 这一层只做纯领域计算：状态机、墨水账本、任务、兑换、订单。
 * HTTP 路由只负责鉴权、参数校验和落盘（见 api.js）。
 *
 * 口径来自 prd/drafts/3.0/MEMBER-POINTS.md：
 * - 会员不改变领地/排名/匹配，只卖作品、表达、效率、身份；
 * - 墨水不是钱，不可购买/转让/提现，180 天过期；
 * - 200 墨水 = 7 天体验（每年最多 3 次），800 墨水 = 30 天（3.0.1）；
 * - 首月 ¥1 与墨水体验互斥；
 * - 取消订阅只关自动续费，权益保留到期。
 */

import { createHmac, randomUUID } from 'node:crypto';
import { ApiError, badRequest, conflict } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const INK_TTL_DAYS = 180;
const TRIAL_7D_DAYS = 7;
const TRIAL_30D_DAYS = 30;
const MAX_TRIAL_7D_PER_YEAR = 3;

export const MEMBER_STATES = Object.freeze([
  'none', 'trial', 'active', 'canceled', 'expired', 'revoked'
]);

export const MEMBER_PLANS = Object.freeze({
  monthly: { id: 'monthly', title: '会员 · 月付', priceFen: 300, months: 1 },
  yearly: { id: 'yearly', title: '会员 · 年付', priceFen: 3000, months: 12 }
});

export const MEMBER_FEATURES = Object.freeze([
  { id: 'lightmap', title: '每月 1 张 4K 城市灯光图', free: '月度预览，带水印', member: '每月 1 张，4K，去水印' },
  { id: 'weekly', title: '创意周报', free: '只能看最近 1 期', member: '每周 1 份，可回看' },
  { id: 'monthly', title: '创意月报', free: '不可生成', member: '每月 1 份，可导出' },
  { id: 'quarterly', title: '创意季报', free: '不可生成', member: '每季 1 份，可打印' },
  { id: 'atlas', title: '年度地图册', free: '不可生成', member: '每年 1 本，年付赠印刷' },
  { id: 'history', title: '历史作品留存', free: '只保留最近 30 天', member: '到期后仍可读 12 个月' },
  { id: 'honor', title: '会员徽章与年度编号', free: '无', member: '年度编号，不交易' },
  { id: 'extra', title: '墨水额外生成', free: '不可用', member: '60 墨水/张，每月 1 次' },
  { id: 'early', title: '新功能优先体验', free: '无', member: '灰度优先，不承诺独占' }
]);

export const INK_TASKS = Object.freeze([
  {
    key: 'first_settlement',
    title: '完成首次结算',
    detail: '记录一次运动并完成结算',
    amount: 30,
    cadence: 'once'
  },
  {
    key: 'profile_complete',
    title: '完善资料',
    detail: '设置昵称和头像',
    amount: 30,
    cadence: 'once'
  },
  {
    key: 'weekly_report',
    title: '查看本周报告',
    detail: '打开本周创意周报',
    amount: 10,
    cadence: 'weekly'
  },
  {
    key: 'first_territory',
    title: '点亮第一块领地',
    detail: '完成一次有效圈地',
    amount: 15,
    cadence: 'once'
  }
]);

export const INK_CATALOG = Object.freeze([
  {
    sku: 'trial_7d',
    title: '7 天会员体验',
    detail: '到期自动结束，不自动续费',
    cost: 200,
    kind: 'trial',
    days: TRIAL_7D_DAYS,
    enabled: true
  },
  {
    sku: 'trial_30d',
    title: '1 个月会员体验',
    detail: '3.0.1 开放，每人每年 1 次',
    cost: 800,
    kind: 'trial',
    days: TRIAL_30D_DAYS,
    enabled: false
  },
  {
    sku: 'extra_lightmap',
    title: '额外 1 张灯光图',
    detail: '成为会员后可用，不替代每月 1 张',
    cost: 60,
    kind: 'extra_lightmap',
    enabled: true
  }
]);

function iso(date) {
  return new Date(date).toISOString();
}

function asDate(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) {
    throw new Error('无效时间');
  }
  return date;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

function addMonths(date, months) {
  const next = new Date(date.getTime());
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

function yearOf(date) {
  return date.getUTCFullYear();
}

function periodKey(cadence, now) {
  if (cadence === 'once') {
    return 'once';
  }
  if (cadence === 'daily') {
    return now.toISOString().slice(0, 10);
  }
  if (cadence === 'weekly') {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const day = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((date - yearStart) / DAY_MS) + 1) / 7);
    return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  }
  if (cadence === 'monthly') {
    return now.toISOString().slice(0, 7);
  }
  if (cadence === 'yearly') {
    return String(now.getUTCFullYear());
  }
  return 'once';
}

export function ensureMembershipData(db) {
  if (!db.memberships || typeof db.memberships !== 'object') {
    db.memberships = {};
  }
  if (!Array.isArray(db.inkLots)) {
    db.inkLots = [];
  }
  if (!Array.isArray(db.inkClaims)) {
    db.inkClaims = [];
  }
  if (!Array.isArray(db.inkLedger)) {
    db.inkLedger = [];
  }
  if (!Array.isArray(db.memberOrders)) {
    db.memberOrders = [];
  }
  if (!Array.isArray(db.memberEvents)) {
    db.memberEvents = [];
  }
}

function newMember(userId, now) {
  return {
    userId,
    state: 'none',
    plan: null,
    source: null,
    startedAt: null,
    expiresAt: null,
    autoRenew: false,
    canceledAt: null,
    trialCount: 0,
    trialYear: yearOf(now),
    trial7Used: false,
    trial30Used: false,
    trial30Year: 0,
    promoUsed: false,
    extraLightmapMonth: null,
    version: 1
  };
}

/**
 * 读取会员记录，并按时间把过期状态物化。
 * 返回 changed：true 表示记录被改成 expired，调用方应保存。
 */
export function memberRecord(db, userId, now = new Date()) {
  ensureMembershipData(db);
  const at = asDate(now);
  let member = db.memberships[userId];
  let changed = false;
  if (!member || typeof member !== 'object') {
    member = newMember(userId, at);
    db.memberships[userId] = member;
    changed = true;
  }
  if (member.trialYear !== yearOf(at)) {
    member.trialYear = yearOf(at);
    member.trialCount = 0;
    member.trial7Used = false;
    changed = true;
  }
  if (member.trial30Year !== yearOf(at)) {
    member.trial30Year = yearOf(at);
    member.trial30Used = false;
    changed = true;
  }
  if ((member.state === 'active' || member.state === 'trial' || member.state === 'canceled') &&
    member.expiresAt && Date.parse(member.expiresAt) <= at.getTime()) {
    member.state = 'expired';
    member.autoRenew = false;
    member.version = (member.version ?? 1) + 1;
    changed = true;
  }
  return { member, changed };
}

export function isEntitled(member, now = new Date()) {
  const at = asDate(now);
  if (!member || !member.expiresAt) {
    return false;
  }
  if (!['trial', 'active', 'canceled'].includes(member.state)) {
    return false;
  }
  return Date.parse(member.expiresAt) > at.getTime();
}

export function inkBalance(db, userId, now = new Date()) {
  ensureMembershipData(db);
  const at = asDate(now);
  return db.inkLots
    .filter((lot) => lot.userId === userId && lot.remaining > 0 && Date.parse(lot.expiresAt) > at.getTime())
    .reduce((sum, lot) => sum + lot.remaining, 0);
}

export function expiringSoon(db, userId, now = new Date()) {
  ensureMembershipData(db);
  const at = asDate(now);
  const horizon = addDays(at, 30).getTime();
  return db.inkLots
    .filter((lot) => lot.userId === userId && lot.remaining > 0 &&
      Date.parse(lot.expiresAt) > at.getTime() && Date.parse(lot.expiresAt) <= horizon)
    .reduce((sum, lot) => sum + lot.remaining, 0);
}

function taskView(db, userId, task, now) {
  const period = periodKey(task.cadence, now);
  const completed = db.inkClaims.some((claim) =>
    claim.userId === userId && claim.taskKey === task.key && claim.period === period);
  let eligible = true;
  let hint = '';
  if (task.key === 'first_settlement') {
    const done = Object.values(db.sessions ?? {}).some((session) =>
      session.userId === userId && session.status === 'finished');
    eligible = done;
    hint = done ? '已满足，可领取' : '先完成一次记录';
  } else if (task.key === 'profile_complete') {
    const user = db.users?.[userId];
    const done = Boolean(user?.nickname && user?.avatarUrl);
    eligible = done;
    hint = done ? '已满足，可领取' : '去设置头像';
  } else if (task.key === 'weekly_report') {
    eligible = true;
    hint = '每周可领 1 次';
  } else if (task.key === 'first_territory') {
    const done = Object.values(db.territories ?? {}).some((territory) =>
      territory.userId === userId);
    eligible = done;
    hint = done ? '已满足，可领取' : '先圈一块地';
  }
  return {
    key: task.key,
    title: task.title,
    detail: task.detail,
    amount: task.amount,
    cadence: task.cadence,
    period,
    completed,
    eligible: eligible && !completed,
    hint: completed ? '本期已领取' : hint
  };
}

export function inkView(db, userId, now = new Date()) {
  ensureMembershipData(db);
  const at = asDate(now);
  return {
    balance: inkBalance(db, userId, at),
    expiringSoon: expiringSoon(db, userId, at),
    lots: db.inkLots
      .filter((lot) => lot.userId === userId && lot.remaining > 0 && Date.parse(lot.expiresAt) > at.getTime())
      .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt))
      .map((lot) => ({
        id: lot.id,
        remaining: lot.remaining,
        expiresAt: lot.expiresAt,
        source: lot.source ?? 'task'
      })),
    tasks: INK_TASKS.map((task) => taskView(db, userId, task, at)),
    catalog: inkCatalogView(db, userId, at)
  };
}

function trialCountThisYear(member, now) {
  if (member.trialYear !== yearOf(now)) {
    return 0;
  }
  return member.trialCount ?? 0;
}

function catalogAvailability(db, userId, sku, now) {
  const { member } = memberRecord(db, userId, now);
  const entitled = isEntitled(member, now);
  if (sku === 'trial_7d') {
    if (entitled) {
      return { available: false, reason: '当前已是会员' };
    }
    if (member.promoUsed) {
      return { available: false, reason: '已用过首月 ¥1，不能同享' };
    }
    if (trialCountThisYear(member, now) >= MAX_TRIAL_7D_PER_YEAR) {
      return { available: false, reason: '今年体验次数已用完' };
    }
    return { available: true, reason: '' };
  }
  if (sku === 'trial_30d') {
    if (!INK_CATALOG.find((item) => item.sku === sku)?.enabled) {
      return { available: false, reason: '3.0.1 开放' };
    }
    if (entitled) {
      return { available: false, reason: '当前已是会员' };
    }
    if (member.promoUsed) {
      return { available: false, reason: '已用过首月 ¥1，不能同享' };
    }
    if (member.trial30Used) {
      return { available: false, reason: '今年已用过 30 天体验' };
    }
    return { available: true, reason: '' };
  }
  if (sku === 'extra_lightmap') {
    if (!entitled) {
      return { available: false, reason: '成为会员后可用' };
    }
    if (member.extraLightmapMonth === periodKey('monthly', now)) {
      return { available: false, reason: '本月已兑换过' };
    }
    return { available: true, reason: '' };
  }
  return { available: false, reason: '暂不可用' };
}

export function inkCatalogView(db, userId, now = new Date()) {
  return INK_CATALOG.map((item) => {
    const availability = catalogAvailability(db, userId, item.sku, now);
    return {
      sku: item.sku,
      title: item.title,
      detail: item.detail,
      cost: item.cost,
      kind: item.kind,
      available: availability.available,
      reason: availability.reason
    };
  });
}

function addLedger(db, userId, delta, reason, now, meta = {}) {
  db.inkLedger.push({
    id: randomUUID(),
    userId,
    delta,
    reason,
    ...meta,
    createdAt: iso(now)
  });
}

function grantInk(db, userId, amount, source, now, idempotencyKey) {
  const lot = {
    id: randomUUID(),
    userId,
    amount,
    remaining: amount,
    source,
    idempotencyKey,
    createdAt: iso(now),
    expiresAt: iso(addDays(now, INK_TTL_DAYS))
  };
  db.inkLots.push(lot);
  addLedger(db, userId, amount, source, now, { lotId: lot.id });
  return lot;
}

export function claimInkTask(db, userId, { taskKey, idempotencyKey } = {}, now = new Date()) {
  ensureMembershipData(db);
  const at = asDate(now);
  const task = INK_TASKS.find((item) => item.key === taskKey);
  if (!task) {
    throw badRequest('未知的墨水任务');
  }
  const key = typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';
  if (key.length === 0 || key.length > 128) {
    throw badRequest('idempotencyKey 必填且不超过 128 字符');
  }
  const existing = db.inkClaims.find((claim) =>
    claim.userId === userId && claim.taskKey === taskKey && claim.idempotencyKey === key);
  if (existing) {
    return { claimed: false, amount: 0, ink: inkView(db, userId, at) };
  }
  const view = taskView(db, userId, task, at);
  if (view.completed) {
    throw conflict('INK_TASK_ALREADY_CLAIMED', '本期已经领取过');
  }
  if (!view.eligible) {
    throw conflict('INK_TASK_NOT_ELIGIBLE', view.hint || '任务尚未完成');
  }
  db.inkClaims.push({
    id: randomUUID(),
    userId,
    taskKey,
    period: view.period,
    idempotencyKey: key,
    amount: task.amount,
    createdAt: iso(at)
  });
  grantInk(db, userId, task.amount, `task:${taskKey}`, at, key);
  return { claimed: true, amount: task.amount, ink: inkView(db, userId, at) };
}

function deductInk(db, userId, amount, reason, now, meta = {}) {
  let left = amount;
  const lots = db.inkLots
    .filter((lot) => lot.userId === userId && lot.remaining > 0 && Date.parse(lot.expiresAt) > now.getTime())
    .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  const used = [];
  for (const lot of lots) {
    if (left <= 0) {
      break;
    }
    const take = Math.min(lot.remaining, left);
    lot.remaining -= take;
    left -= take;
    used.push({ lotId: lot.id, amount: take });
  }
  if (left > 0) {
    throw conflict('INK_INSUFFICIENT', '墨水不足');
  }
  addLedger(db, userId, -amount, reason, now, { ...meta, lots: used });
}

function applyTrial(db, userId, member, sku, days, now) {
  const expiresAt = addDays(now, days);
  member.state = 'trial';
  member.plan = null;
  member.source = 'ink';
  member.startedAt = iso(now);
  member.expiresAt = iso(expiresAt);
  member.autoRenew = false;
  member.canceledAt = null;
  member.version = (member.version ?? 1) + 1;
  if (sku === 'trial_7d') {
    member.trial7Used = true;
    member.trialCount = (member.trialCount ?? 0) + 1;
  } else {
    member.trial30Used = true;
  }
  db.memberEvents.push({
    id: randomUUID(),
    userId,
    type: 'trial_started',
    sku,
    at: iso(now),
    expiresAt: member.expiresAt
  });
}

export function redeemInk(db, userId, { sku, idempotencyKey } = {}, now = new Date()) {
  ensureMembershipData(db);
  const at = asDate(now);
  const item = INK_CATALOG.find((entry) => entry.sku === sku);
  if (!item) {
    throw badRequest('未知的兑换项');
  }
  const key = typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';
  if (key.length === 0 || key.length > 128) {
    throw badRequest('idempotencyKey 必填且不超过 128 字符');
  }
  const previous = db.inkLedger.find((entry) =>
    entry.userId === userId && entry.idempotencyKey === key && entry.delta < 0);
  if (previous) {
    return { redeemed: false, entitlement: entitlementView(db, userId, at), ink: inkView(db, userId, at) };
  }
  const availability = catalogAvailability(db, userId, sku, at);
  if (!availability.available) {
    throw conflict('INK_SKU_UNAVAILABLE', availability.reason || '暂不可兑换');
  }
  const balance = inkBalance(db, userId, at);
  if (balance < item.cost) {
    throw conflict('INK_INSUFFICIENT', `还差 ${item.cost - balance} 墨水`);
  }
  deductInk(db, userId, item.cost, `redeem:${sku}`, at, { idempotencyKey: key, sku });
  const { member } = memberRecord(db, userId, at);
  if (item.kind === 'trial') {
    applyTrial(db, userId, member, sku, item.days, at);
  } else if (item.kind === 'extra_lightmap') {
    member.extraLightmapMonth = periodKey('monthly', at);
    member.version = (member.version ?? 1) + 1;
    db.memberEvents.push({
      id: randomUUID(),
      userId,
      type: 'extra_lightmap_redeemed',
      at: iso(at)
    });
  }
  return { redeemed: true, entitlement: entitlementView(db, userId, at), ink: inkView(db, userId, at) };
}

export function activatePaid(db, userId, {
  plan = 'monthly',
  source = 'iap',
  orderId = '',
  amountFen = null,
  promo = false
} = {}, now = new Date()) {
  ensureMembershipData(db);
  const at = asDate(now);
  const planSpec = MEMBER_PLANS[plan];
  if (!planSpec) {
    throw badRequest('未知的订阅方案');
  }
  const { member } = memberRecord(db, userId, at);
  const base = isEntitled(member, at) && member.expiresAt
    ? new Date(member.expiresAt)
    : at;
  const expiresAt = addMonths(base, planSpec.months);
  member.state = 'active';
  member.plan = plan;
  member.source = source;
  member.startedAt = member.startedAt ?? iso(at);
  member.expiresAt = iso(expiresAt);
  member.autoRenew = true;
  member.canceledAt = null;
  if (promo) {
    member.promoUsed = true;
  }
  member.version = (member.version ?? 1) + 1;
  db.memberOrders.push({
    id: orderId || randomUUID(),
    userId,
    plan,
    source,
    amountFen: amountFen ?? (promo ? 100 : planSpec.priceFen),
    status: 'paid',
    promo: Boolean(promo),
    createdAt: iso(at),
    paidAt: iso(at)
  });
  db.memberEvents.push({
    id: randomUUID(),
    userId,
    type: 'subscription_activated',
    plan,
    source,
    at: iso(at),
    expiresAt: member.expiresAt
  });
  return member;
}

export function cancelSubscription(db, userId, now = new Date()) {
  const at = asDate(now);
  const { member } = memberRecord(db, userId, at);
  if (!isEntitled(member, at) || (member.state !== 'active' && member.state !== 'canceled')) {
    throw conflict('MEMBER_NOT_ACTIVE', '当前没有可取消的自动续费');
  }
  if (member.state === 'canceled') {
    return member;
  }
  member.state = 'canceled';
  member.autoRenew = false;
  member.canceledAt = iso(at);
  member.version = (member.version ?? 1) + 1;
  db.memberEvents.push({
    id: randomUUID(),
    userId,
    type: 'subscription_canceled',
    at: iso(at),
    expiresAt: member.expiresAt
  });
  return member;
}

export function resumeSubscription(db, userId, now = new Date()) {
  const at = asDate(now);
  const { member } = memberRecord(db, userId, at);
  if (!isEntitled(member, at) || member.state !== 'canceled') {
    throw conflict('MEMBER_NOT_CANCELED', '当前没有可恢复的订阅');
  }
  member.state = 'active';
  member.autoRenew = true;
  member.canceledAt = null;
  member.version = (member.version ?? 1) + 1;
  db.memberEvents.push({
    id: randomUUID(),
    userId,
    type: 'subscription_resumed',
    at: iso(at),
    expiresAt: member.expiresAt
  });
  return member;
}

export function listOrders(db, userId) {
  ensureMembershipData(db);
  return db.memberOrders
    .filter((order) => order.userId === userId)
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((order) => ({ ...order }));
}

function secret() {
  return (process.env.MEMBER_ENTITLEMENT_SECRET ?? '').trim() || 'dev-only-member-entitlement-secret';
}

export function signEntitlement(userId, member) {
  const payload = [
    userId,
    member.state,
    member.plan ?? '',
    member.expiresAt ?? '',
    member.version ?? 1
  ].join('|');
  return createHmac('sha256', secret()).update(payload).digest('hex');
}

export function entitlementView(db, userId, now = new Date()) {
  const at = asDate(now);
  const { member } = memberRecord(db, userId, at);
  const active = isEntitled(member, at);
  const expires = member.expiresAt ? Date.parse(member.expiresAt) : 0;
  const daysLeft = expires > at.getTime()
    ? Math.ceil((expires - at.getTime()) / DAY_MS)
    : 0;
  return {
    state: member.state,
    plan: member.plan,
    source: member.source,
    isMember: active,
    startedAt: member.startedAt,
    expiresAt: member.expiresAt,
    daysLeft,
    autoRenew: Boolean(member.autoRenew),
    features: MEMBER_FEATURES.map((feature) => ({ ...feature })),
    signature: signEntitlement(userId, member),
    version: member.version ?? 1
  };
}

function memberStats(db, userId) {
  const sessions = Object.values(db.sessions ?? {}).filter(
    (session) => session.userId === userId && session.status === 'finished'
  );
  const days = new Set(
    sessions.map((session) => String(session.startedAt ?? '').slice(0, 10)).filter(Boolean)
  ).size;
  const cities = new Set(
    sessions.map((session) => session.city).filter(Boolean)
  ).size;
  const distanceM = sessions.reduce(
    (sum, session) => sum + (Number(session.distanceM) || 0), 0
  );
  return {
    sessions: sessions.length,
    days,
    cities,
    distanceM: Math.round(distanceM),
    lightmaps: 0,
    weeklies: 0
  };
}

function isoWeekKey(dateText) {
  const date = new Date(String(dateText).slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return date.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}

function listMemberWorks(db, userId) {
  const sessions = Object.values(db.sessions ?? {})
    .filter((session) => session.userId === userId && session.status === 'finished')
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  const weeks = new Map();
  const months = new Map();
  const addCity = (entry, session) => {
    if (!session.city) {
      return;
    }
    const city = entry.cities.get(session.city) ?? { name: session.city, count: 0, distanceM: 0 };
    city.count += 1;
    city.distanceM += Number(session.distanceM) || 0;
    entry.cities.set(session.city, city);
  };
  const cityList = (entry) => Array.from(entry.cities.values())
    .sort((a, b) => b.count - a.count)
    .map((city) => ({
      name: city.name,
      count: city.count,
      distanceKm: (city.distanceM / 1000).toFixed(1)
    }));
  for (const session of sessions) {
    const month = String(session.startedAt ?? '').slice(0, 7);
    if (!month) {
      continue;
    }
    const entry = months.get(month) ?? { cities: new Map(), distanceM: 0, sessions: 0 };
    addCity(entry, session);
    entry.distanceM += Number(session.distanceM) || 0;
    entry.sessions += 1;
    months.set(month, entry);

    const weekKey = isoWeekKey(session.startedAt);
    if (weekKey) {
      const week = weeks.get(weekKey) ?? { cities: new Map(), distanceM: 0, sessions: 0 };
      addCity(week, session);
      week.distanceM += Number(session.distanceM) || 0;
      week.sessions += 1;
      weeks.set(weekKey, week);
    }
  }
  const weekWorks = Array.from(weeks.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, entry]) => ({
      id: 'weekly-' + key,
      type: 'weekly',
      title: '第 ' + Number(key.slice(-2)) + ' 周 · 创意周报',
      subtitle: entry.sessions + ' 次记录 · ' + entry.cities.size + ' 座城市 · ' + (entry.distanceM / 1000).toFixed(1) + ' 公里',
      status: 'ready',
      stats: { sessions: entry.sessions, cities: entry.cities.size, distanceKm: (entry.distanceM / 1000).toFixed(1) },
      cities: cityList(entry)
    }));
  const monthWorks = Array.from(months.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .flatMap(([month, entry]) => {
      const km = (entry.distanceM / 1000).toFixed(1);
      const stats = { sessions: entry.sessions, cities: entry.cities.size, distanceKm: km };
      const cities = cityList(entry);
      return [
        {
          id: 'lightmap-' + month,
          type: 'lightmap',
          title: month + ' 城市灯光图',
          subtitle: entry.cities.size + ' 座城市 · ' + km + ' 公里',
          status: 'ready',
          stats,
          cities
        },
        {
          id: 'monthly-' + month,
          type: 'monthly',
          title: month + ' 创意月报',
          subtitle: '6 页 · 城市、里程与停留',
          status: 'ready',
          stats,
          cities
        }
      ];
    });
  return [...weekWorks, ...monthWorks];
}

function listMemberCities(db, userId) {
  const cities = new Map();
  for (const session of Object.values(db.sessions ?? {})) {
    if (session.userId !== userId || session.status !== 'finished' || !session.city) {
      continue;
    }
    const entry = cities.get(session.city) ?? { name: session.city, count: 0, distanceM: 0, lastAt: '' };
    entry.count += 1;
    entry.distanceM += Number(session.distanceM) || 0;
    if (String(session.startedAt) > entry.lastAt) {
      entry.lastAt = String(session.startedAt);
    }
    cities.set(session.city, entry);
  }
  return Array.from(cities.values())
    .sort((a, b) => b.count - a.count)
    .map((entry) => ({
      name: entry.name,
      count: entry.count,
      distanceKm: (entry.distanceM / 1000).toFixed(1),
      lastAt: entry.lastAt
    }));
}

export function memberView(db, userId, now = new Date()) {
  ensureMembershipData(db);
  const at = asDate(now);
  const user = db.users?.[userId] ?? null;
  return {
    user: user ? {
      id: user.id,
      nickname: user.nickname,
      shortCode: user.shortCode ?? null,
      avatarUrl: user.avatarUrl ?? null
    } : null,
    entitlement: entitlementView(db, userId, at),
    ink: inkView(db, userId, at),
    stats: memberStats(db, userId),
    cities: listMemberCities(db, userId),
    works: listMemberWorks(db, userId),
    orders: listOrders(db, userId)
  };
}

export function parseIdempotencyKey(raw) {
  if (raw === undefined || raw === null) {
    return '';
  }
  if (typeof raw !== 'string') {
    throw badRequest('idempotencyKey 必须是字符串');
  }
  return raw.trim();
}

export { DAY_MS, INK_TTL_DAYS };
