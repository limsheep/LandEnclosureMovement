import assert from 'node:assert/strict';
import test from 'node:test';
import { startTestServer, devLogin, runSession, loopPoints } from './helpers.js';
import { activatePaid } from '../src/membership.js';

async function fresh() {
  const t = await startTestServer();
  const login = await devLogin(t.api, '会员测试');
  return { ...t, token: login.token, userId: login.user.id };
}

test('新用户会员状态为 none，7 天体验可兑换', async () => {
  const t = await fresh();
  try {
    const view = await t.api.ok('GET', '/member', { token: t.token });
    assert.equal(view.entitlement.state, 'none');
    assert.equal(view.entitlement.isMember, false);
    assert.equal(view.ink.balance, 0);
    const trial = view.ink.catalog.find((item) => item.sku === 'trial_7d');
    assert.equal(trial.available, true);
    assert.equal(trial.cost, 200);
    assert.equal(view.ink.tasks.find((item) => item.key === 'first_settlement').eligible, false);
  } finally {
    await t.close();
  }
});

test('完成结算后可领 30 墨水，幂等重放不重复加墨', async () => {
  const t = await fresh();
  try {
    await runSession(t.api, t.token, 'run', loopPoints());
    const first = await t.api.ok('POST', '/member/ink/claim', {
      token: t.token,
      body: { taskKey: 'first_settlement', idempotencyKey: 'claim-1' }
    });
    assert.equal(first.claimed, true);
    assert.equal(first.amount, 30);
    assert.equal(first.ink.balance, 30);

    const replay = await t.api.ok('POST', '/member/ink/claim', {
      token: t.token,
      body: { taskKey: 'first_settlement', idempotencyKey: 'claim-1' }
    });
    assert.equal(replay.claimed, false);
    assert.equal(replay.ink.balance, 30);
  } finally {
    await t.close();
  }
});

test('墨水不足时兑换 7 天体验返回 409', async () => {
  const t = await fresh();
  try {
    const result = await t.api.raw('POST', '/member/ink/redeem', {
      token: t.token,
      body: { sku: 'trial_7d', idempotencyKey: 'redeem-1' }
    });
    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'INK_INSUFFICIENT');
  } finally {
    await t.close();
  }
});

test('200 墨水兑换 7 天体验：不自动续费，权益只到到期日', async () => {
  const t = await fresh();
  try {
    t.store.db.inkLots.push({
      id: 'lot-test-1',
      userId: t.userId,
      amount: 260,
      remaining: 260,
      source: 'test',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 180 * 86400000).toISOString()
    });
    await t.store.save();

    const result = await t.api.ok('POST', '/member/ink/redeem', {
      token: t.token,
      body: { sku: 'trial_7d', idempotencyKey: 'redeem-2' }
    });
    assert.equal(result.redeemed, true);
    assert.equal(result.ink.balance, 60);
    assert.equal(result.entitlement.state, 'trial');
    assert.equal(result.entitlement.autoRenew, false);
    assert.equal(result.entitlement.daysLeft, 7);
    assert.ok(result.entitlement.expiresAt);

    const again = await t.api.raw('POST', '/member/ink/redeem', {
      token: t.token,
      body: { sku: 'trial_7d', idempotencyKey: 'redeem-3' }
    });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'INK_SKU_UNAVAILABLE');
  } finally {
    await t.close();
  }
});

test('订阅取消只关自动续费，恢复后重新开启', async () => {
  const t = await fresh();
  try {
    activatePaid(t.store.db, t.userId, {
      plan: 'monthly',
      source: 'iap',
      orderId: 'order-1'
    });
    await t.store.save();

    let view = await t.api.ok('GET', '/member', { token: t.token });
    assert.equal(view.entitlement.state, 'active');
    assert.equal(view.entitlement.isMember, true);
    assert.equal(view.entitlement.autoRenew, true);
    assert.equal(view.orders.length, 1);
    assert.equal(view.orders[0].amountFen, 300);

    const canceled = await t.api.ok('POST', '/member/subscription/cancel', {
      token: t.token,
      body: {}
    });
    assert.equal(canceled.entitlement.state, 'canceled');
    assert.equal(canceled.entitlement.isMember, true);
    assert.equal(canceled.entitlement.autoRenew, false);

    view = await t.api.ok('GET', '/member', { token: t.token });
    assert.equal(view.entitlement.state, 'canceled');
    assert.equal(view.entitlement.isMember, true);

    const resumed = await t.api.ok('POST', '/member/subscription/resume', {
      token: t.token,
      body: {}
    });
    assert.equal(resumed.entitlement.state, 'active');
    assert.equal(resumed.entitlement.autoRenew, true);
  } finally {
    await t.close();
  }
});

test('首月 ¥1 与墨水体验互斥', async () => {
  const t = await fresh();
  try {
    activatePaid(t.store.db, t.userId, {
      plan: 'monthly',
      source: 'iap',
      orderId: 'order-promo',
      promo: true
    });
    t.store.db.memberships[t.userId].expiresAt = new Date(Date.now() - 1000).toISOString();
    t.store.db.memberships[t.userId].state = 'expired';
    await t.store.save();

    const view = await t.api.ok('GET', '/member', { token: t.token });
    const trial = view.ink.catalog.find((item) => item.sku === 'trial_7d');
    assert.equal(trial.available, false);
    assert.match(trial.reason, /首月/);
  } finally {
    await t.close();
  }
});

test('墨水过期后不计入余额', async () => {
  const t = await fresh();
  try {
    t.store.db.inkLots.push({
      id: 'lot-expired',
      userId: t.userId,
      amount: 50,
      remaining: 50,
      source: 'test',
      createdAt: new Date(Date.now() - 200 * 86400000).toISOString(),
      expiresAt: new Date(Date.now() - 86400000).toISOString()
    });
    await t.store.save();
    const view = await t.api.ok('GET', '/member/ink', { token: t.token });
    assert.equal(view.ink.balance, 0);
  } finally {
    await t.close();
  }
});

test('member works includes weekly and monthly aggregates', async () => {
  const t = await fresh();
  try {
    await runSession(t.api, t.token, 'run', loopPoints());
    for (const session of Object.values(t.store.db.sessions ?? {})) {
      if (session.userId === t.userId) session.city = '上海';
    }
    await t.store.save();
    const view = await t.api.ok('GET', '/member', { token: t.token });
    const weekly = view.works.find((work) => work.type === 'weekly');
    assert.ok(weekly);
    assert.ok(view.works.some((work) => work.type === 'monthly'));
    assert.ok(view.works.every((work) => work.stats && typeof work.stats.sessions === 'number'));
    assert.equal(weekly.cities.length, 1);
    assert.equal(weekly.cities[0].name, '上海');
    assert.equal(weekly.cities[0].count, 1);
  } finally {
    await t.close();
  }
});

test('CORS 预检允许 WebView 携带会员 token', async () => {
  const t = await startTestServer();
  try {
    const response = await fetch(`${t.api.base}/member`, {
      method: 'OPTIONS',
      headers: {
        origin: 'file://',
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'authorization,content-type'
      }
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.match(response.headers.get('access-control-allow-headers') ?? '', /authorization/i);
  } finally {
    await t.close();
  }
});
