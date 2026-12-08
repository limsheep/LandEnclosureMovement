/**
 * 浏览器预览用的本地 Bridge。原生容器里不会加载它。
 * 数据只存在 localStorage，不产生真实扣款。
 */
const KEY = 'dsh.member.mock.v1';
const DAY = 86400000;

const FEATURES = [
  { id: 'lightmap', title: '每月 1 张 4K 城市灯光图', free: '月度预览，带水印', member: '每月 1 张，4K，去水印' },
  { id: 'weekly', title: '创意周报', free: '只能看最近 1 期', member: '每周 1 份，可回看' },
  { id: 'monthly', title: '创意月报', free: '不可生成', member: '每月 1 份，可导出' },
  { id: 'quarterly', title: '创意季报', free: '不可生成', member: '每季 1 份，可打印' },
  { id: 'atlas', title: '年度地图册', free: '不可生成', member: '每年 1 本，年付赠印刷' },
  { id: 'history', title: '历史作品留存', free: '只保留最近 30 天', member: '到期后仍可读 12 个月' },
  { id: 'honor', title: '会员徽章与年度编号', free: '无', member: '年度编号，不交易' },
  { id: 'extra', title: '墨水额外生成', free: '不可用', member: '60 墨水/张，每月 1 次' },
  { id: 'early', title: '新功能优先体验', free: '无', member: '灰度优先，不承诺独占' }
];

const CATALOG = [
  { sku: 'trial_7d', title: '7 天会员体验', detail: '到期自动结束，不自动续费', cost: 200, kind: 'trial', days: 7, enabled: true },
  { sku: 'trial_30d', title: '1 个月会员体验', detail: '3.0.1 开放，每人每年 1 次', cost: 800, kind: 'trial', days: 30, enabled: false },
  { sku: 'extra_lightmap', title: '额外 1 张灯光图', detail: '成为会员后可用，不替代每月 1 张', cost: 60, kind: 'extra_lightmap', enabled: true }
];

const TASKS = [
  { key: 'first_settlement', title: '完成首次结算', detail: '记录一次运动并完成结算', amount: 30, cadence: 'once' },
  { key: 'profile_complete', title: '完善资料', detail: '设置昵称和头像', amount: 30, cadence: 'once' },
  { key: 'weekly_report', title: '查看本周报告', detail: '打开本周创意周报', amount: 10, cadence: 'weekly' },
  { key: 'first_territory', title: '点亮第一块领地', detail: '完成一次有效圈地', amount: 15, cadence: 'once' }
];

const CITIES = [
  { name: '上海', count: 32, distanceKm: '184.6', lastAt: '2026-11-29' },
  { name: '北京', count: 18, distanceKm: '142.0', lastAt: '2026-10-18' }
];

const WORKS = [
  { id: 'weekly-2026-W49', type: 'weekly', title: '第 49 周 · 创意周报', subtitle: '4 次记录 · 1 座城市 · 42.6 公里', status: 'ready', stats: { sessions: 4, cities: 1, distanceKm: '42.6' }, cities: [{ name: '上海', count: 4, distanceKm: '42.6' }] },
  { id: 'lightmap-2026-11', type: 'lightmap', title: '2026-11 城市灯光图', subtitle: '12 座城市 · 1,840 公里', status: 'ready', stats: { sessions: 50, cities: 12, distanceKm: '1840.0' }, cities: CITIES },
  { id: 'monthly-2026-11', type: 'monthly', title: '2026-11 创意月报', subtitle: '6 页 · 城市、里程与停留', status: 'ready', stats: { sessions: 50, cities: 12, distanceKm: '1840.0' }, cities: CITIES }
];

function now() { return Date.now(); }
function iso(ms) { return new Date(ms).toISOString(); }

function activeState() {
  const at = now();
  return {
    user: { id: 'mock-user', nickname: '林间', shortCode: '000128', avatarUrl: null },
    entitlement: {
      state: 'active',
      plan: 'monthly',
      source: 'iap',
      isMember: true,
      startedAt: iso(at - 3 * DAY),
      expiresAt: iso(at + 31 * DAY),
      daysLeft: 31,
      autoRenew: true,
      features: FEATURES,
      signature: 'mock',
      version: 1
    },
    ink: {
      balance: 260,
      expiringSoon: 40,
      lots: [
        { id: 'lot-a', remaining: 220, expiresAt: iso(at + 120 * DAY), source: 'task' },
        { id: 'lot-b', remaining: 40, expiresAt: iso(at + 19 * DAY), source: 'task' }
      ],
      tasks: [
        { key: 'first_settlement', title: '完成首次结算', detail: '记录一次运动并完成结算', amount: 30, cadence: 'once', period: 'once', completed: true, eligible: false, hint: '本期已领取' },
        { key: 'profile_complete', title: '完善资料', detail: '设置昵称和头像', amount: 30, cadence: 'once', period: 'once', completed: false, eligible: false, hint: '去设置头像' },
        { key: 'weekly_report', title: '查看本周报告', detail: '打开本周创意周报', amount: 10, cadence: 'weekly', period: '2026-W49', completed: false, eligible: true, hint: '每周可领 1 次' },
        { key: 'first_territory', title: '点亮第一块领地', detail: '完成一次有效圈地', amount: 15, cadence: 'once', period: 'once', completed: true, eligible: false, hint: '本期已领取' }
      ],
      catalog: catalogFor(true)
    },
    orders: [
      { id: '20261208-0712', plan: 'monthly', source: 'iap', amountFen: 300, status: 'paid', promo: false, createdAt: iso(at - 4 * DAY), paidAt: iso(at - 4 * DAY) },
      { id: '20261108-0321', plan: 'monthly', source: 'iap', amountFen: 300, status: 'paid', promo: false, createdAt: iso(at - 34 * DAY), paidAt: iso(at - 34 * DAY) }
    ],
    stats: { settlements: 50, days: 128, cities: 12, distanceM: 1840000, lightmaps: 1, weeklies: 4 },
    cities: CITIES,
    works: WORKS
  };
}

function freeState() {
  const at = now();
  return {
    user: { id: 'mock-user', nickname: '林间', shortCode: '000128', avatarUrl: null },
    entitlement: {
      state: 'none', plan: null, source: null, isMember: false,
      startedAt: null, expiresAt: null, daysLeft: 0, autoRenew: false,
      features: FEATURES, signature: 'mock', version: 1
    },
    ink: {
      balance: 0, expiringSoon: 0, lots: [],
      tasks: [
        { key: 'first_settlement', title: '完成首次结算', detail: '记录一次运动并完成结算', amount: 30, cadence: 'once', period: 'once', completed: false, eligible: false, hint: '先完成一次记录' },
        { key: 'profile_complete', title: '完善资料', detail: '设置昵称和头像', amount: 30, cadence: 'once', period: 'once', completed: false, eligible: false, hint: '去设置头像' },
        { key: 'weekly_report', title: '查看本周报告', detail: '打开本周创意周报', amount: 10, cadence: 'weekly', period: '2026-W49', completed: false, eligible: true, hint: '每周可领 1 次' },
        { key: 'first_territory', title: '点亮第一块领地', detail: '完成一次有效圈地', amount: 15, cadence: 'once', period: 'once', completed: false, eligible: false, hint: '先圈一块地' }
      ],
      catalog: catalogFor(false)
    },
    orders: [],
    stats: { settlements: 0, days: 0, cities: 0, distanceM: 0, lightmaps: 0, weeklies: 0 },
    cities: [],
    works: []
  };
}

function catalogFor(isMember) {
  return CATALOG.map((item) => {
    if (item.sku === 'trial_7d') {
      return {
        sku: item.sku, title: item.title, detail: item.detail, cost: item.cost, kind: item.kind,
        available: !isMember, reason: isMember ? '当前已是会员' : ''
      };
    }
    if (item.sku === 'trial_30d') {
      return {
        sku: item.sku, title: item.title, detail: item.detail, cost: item.cost, kind: item.kind,
        available: false, reason: '3.0.1 开放'
      };
    }
    return {
      sku: item.sku, title: item.title, detail: item.detail, cost: item.cost, kind: item.kind,
      available: isMember, reason: isMember ? '' : '成为会员后可用'
    };
  });
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {
    // 隐私模式或损坏数据时退回默认值。
  }
  return null;
}

function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // 不阻断预览。
  }
}

function initial() {
  const params = new URLSearchParams(location.search);
  return params.get('state') === 'free' ? freeState() : activeState();
}

function refreshMock(state) {
  const at = now();
  if (state.entitlement.expiresAt && Date.parse(state.entitlement.expiresAt) <= at &&
    ['active', 'trial', 'canceled'].includes(state.entitlement.state)) {
    state.entitlement.state = 'expired';
    state.entitlement.isMember = false;
    state.entitlement.autoRenew = false;
    state.entitlement.daysLeft = 0;
  }
  state.entitlement.features = FEATURES;
  state.ink.catalog = catalogFor(state.entitlement.isMember);
  save(state);
  return state;
}

function addInk(state, amount, source) {
  state.ink.balance += amount;
  state.ink.lots.push({
    id: `lot-${Math.random().toString(36).slice(2, 8)}`,
    remaining: amount,
    expiresAt: iso(now() + 180 * DAY),
    source
  });
}

function deductInk(state, amount) {
  if (state.ink.balance < amount) {
    throw new Error(`还差 ${amount - state.ink.balance} 墨水`);
  }
  state.ink.balance -= amount;
  let left = amount;
  state.ink.lots.sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  for (const lot of state.ink.lots) {
    if (left <= 0) break;
    const take = Math.min(lot.remaining, left);
    lot.remaining -= take;
    left -= take;
  }
  state.ink.lots = state.ink.lots.filter((lot) => lot.remaining > 0);
}

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function findTask(state, key) {
  return state.ink.tasks.find((task) => task.key === key);
}

window.H5Mock = {
  isMock: true,

  async call(method, args = {}) {
    let state = load() ?? initial();
    state = refreshMock(state);

    if (method === 'member.get') {
      return state;
    }
    if (method === 'entitlement.get') {
      return { entitlement: state.entitlement };
    }
    if (method === 'ink.get') {
      return { ink: state.ink };
    }
    if (method === 'ink.claim') {
      const task = findTask(state, args.taskKey);
      if (!task) fail('INK_TASK_UNKNOWN', '未知任务');
      if (task.completed) fail('INK_TASK_ALREADY_CLAIMED', '本期已领取');
      if (!task.eligible) fail('INK_TASK_NOT_ELIGIBLE', task.hint || '任务尚未完成');
      task.completed = true;
      task.eligible = false;
      task.hint = '本期已领取';
      addInk(state, task.amount, `task:${task.key}`);
      save(state);
      return { claimed: true, amount: task.amount, ink: state.ink };
    }
    if (method === 'ink.redeem') {
      const item = state.ink.catalog.find((entry) => entry.sku === args.sku);
      if (!item) fail('INK_SKU_UNKNOWN', '未知兑换项');
      if (!item.available) fail('INK_SKU_UNAVAILABLE', item.reason || '暂不可兑换');
      if (state.ink.balance < item.cost) fail('INK_INSUFFICIENT', '墨水不足');
      deductInk(state, item.cost);
      if (item.kind === 'trial') {
        state.entitlement.state = 'trial';
        state.entitlement.plan = null;
        state.entitlement.source = 'ink';
        state.entitlement.isMember = true;
        state.entitlement.startedAt = iso(now());
        state.entitlement.expiresAt = iso(now() + item.days * DAY);
        state.entitlement.daysLeft = item.days;
        state.entitlement.autoRenew = false;
        state.entitlement.version = (state.entitlement.version || 1) + 1;
      }
      save(state);
      return { redeemed: true, entitlement: state.entitlement, ink: state.ink };
    }
    if (method === 'purchase.start') {
      if (state.entitlement.isMember) fail('MEMBER_ALREADY_ACTIVE', '当前已是会员');
      if (!['monthly', 'yearly', 'promo'].includes(args.plan)) fail('PLAN_UNKNOWN', '未知方案');
      const yearly = args.plan === 'yearly';
      const promo = args.plan === 'promo';
      const amount = promo ? 100 : (yearly ? 3000 : 300);
      state.entitlement.state = 'active';
      state.entitlement.plan = yearly ? 'yearly' : 'monthly';
      state.entitlement.source = 'mock';
      state.entitlement.isMember = true;
      state.entitlement.startedAt = iso(now());
      state.entitlement.expiresAt = iso(now() + (yearly ? 365 : 31) * DAY);
      state.entitlement.daysLeft = yearly ? 365 : 31;
      state.entitlement.autoRenew = true;
      state.entitlement.version = (state.entitlement.version || 1) + 1;
      state.orders.unshift({
        id: `mock-${Date.now()}`,
        plan: yearly ? 'yearly' : 'monthly',
        source: 'mock',
        amountFen: amount,
        status: 'paid',
        promo,
        createdAt: iso(now()),
        paidAt: iso(now())
      });
      save(state);
      return { ok: true, entitlement: state.entitlement, mock: true };
    }
    if (method === 'subscription.cancel') {
      if (!state.entitlement.isMember || !['active', 'canceled'].includes(state.entitlement.state)) {
        fail('MEMBER_NOT_ACTIVE', '当前没有可取消的自动续费');
      }
      state.entitlement.state = 'canceled';
      state.entitlement.autoRenew = false;
      save(state);
      return { entitlement: state.entitlement };
    }
    if (method === 'subscription.resume') {
      if (!state.entitlement.isMember || state.entitlement.state !== 'canceled') {
        fail('MEMBER_NOT_CANCELED', '当前没有可恢复的订阅');
      }
      state.entitlement.state = 'active';
      state.entitlement.autoRenew = true;
      save(state);
      return { entitlement: state.entitlement };
    }
    if (method === 'member.orders') {
      return { orders: state.orders };
    }
    fail('BRIDGE_METHOD_UNKNOWN', `未实现的 Bridge 方法：${method}`);
  }
};
