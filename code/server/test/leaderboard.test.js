import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertAreaClose,
  devLogin,
  getMe,
  loopPoints,
  runSession,
  startTestServer
} from './helpers.js';

test('排行榜：城市 / 全国、前 100 + 本人名次、无领地 me=null', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const alice = await devLogin(api, '榜首阿甲');
  const bob = await devLogin(api, '榜眼阿乙');
  const nobody = await devLogin(api, '无地阿丙');

  // A 60,000 m²，B 40,000 m²，位置都在杭州附近。
  const a = await runSession(
    api, alice.token, 'run', loopPoints({ width: 300, height: 200, spacing: 10 })
  );
  assert.equal(a.finish.result, 'granted');
  const b = await runSession(
    api, bob.token, 'run',
    loopPoints({ x0: 2000, y0: 2000, width: 200, height: 200, spacing: 10 })
  );
  assert.equal(b.finish.result, 'granted');

  const national = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: nobody.token
  });
  assert.equal(national.scope, 'national');
  assert.equal(national.city, null);
  assert.equal(national.entries.length, 2);
  assert.equal(national.entries[0].user.id, alice.user.id);
  assert.equal(national.entries[0].rank, 1);
  assert.equal(national.entries[1].user.id, bob.user.id);
  assert.equal(national.entries[1].rank, 2);
  assertAreaClose(national.entries[0].areaM2, 60000, 0.03, 'A 榜');
  assert.equal(national.me, null, '无领地不进榜');

  const nationalForAlice = await api.ok('GET', '/leaderboard?sport=run&scope=national', {
    token: alice.token
  });
  assert.equal(nationalForAlice.me.rank, 1);
  assert.equal(nationalForAlice.me.user.id, alice.user.id);

  const city = await api.ok('GET', '/leaderboard?sport=run&scope=city', {
    token: alice.token
  });
  assert.equal(city.city, '杭州');
  assert.equal(city.entries.length, 2);
  assert.equal(city.me.rank, 1);

  const otherCity = await api.ok(
    'GET', '/leaderboard?sport=run&scope=city&city=' + encodeURIComponent('上海'),
    { token: alice.token }
  );
  assert.equal(otherCity.city, '上海');
  assert.equal(otherCity.entries.length, 0);
  assert.equal(otherCity.me, null);

  const cityForNobody = await api.ok(
    'GET', '/leaderboard?sport=run&scope=city&city=' + encodeURIComponent('杭州'),
    { token: nobody.token }
  );
  assert.equal(cityForNobody.entries.length, 2);
  assert.equal(cityForNobody.me, null);

  // 无领地且不传 city：城市未知，不能把全国榜当成城市榜返回。
  const unknownCity = await api.ok('GET', '/leaderboard?sport=run&scope=city', {
    token: nobody.token
  });
  assert.equal(unknownCity.city, null);
  assert.equal(unknownCity.entries.length, 0);
  assert.equal(unknownCity.me, null);

  const me = await getMe(api, alice.token);
  assert.equal(me.city, '杭州');
});
