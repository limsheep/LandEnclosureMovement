import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, devLogin, startSession, loopPoints } from './helpers.js';

/**
 * 记录详情要能直接打开展示这块地战报卡，所以结算完成后会话必须带上它圈出的领地 id。
 * 这个 id 记在 session.finish 里，会话列表与详情都透出 territoryId。
 */
test('圈地成功的记录带上 territoryId，列表与详情一致', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const auth = await devLogin(api, '圈地的人');

  const session = await startSession(api, auth.token, 'walk');
  // 步行门槛：周长 ≥150 m、面积 ≥500 m²、速度 2-8 km/h，60 m × 40 m 刚好在门槛上。
  const points = loopPoints({ width: 60, height: 40, spacing: 5 }, { dtMs: 3000, speed: 1.5 });
  const finish = await api.ok('POST', `/sessions/${session.id}/finish`, {
    token: auth.token,
    body: { points }
  });

  assert.equal(finish.result, 'granted');
  assert.equal(typeof finish.territoryId, 'string');
  assert.ok(finish.territoryId.length > 0, '结算结果里要带圈出的领地 id');

  const detail = await api.ok('GET', `/sessions/${session.id}`, { token: auth.token });
  assert.equal(detail.session.territoryId, finish.territoryId);

  const list = await api.ok('GET', '/sessions', { token: auth.token });
  const listed = list.sessions.find((item) => item.id === session.id);
  assert.equal(listed.territoryId, finish.territoryId);

  const territory = await api.ok('GET', `/territories/${finish.territoryId}`, { token: auth.token });
  assert.equal(territory.territory.sport, 'walk');
});

test('没圈成的记录 territoryId 为空，前端不显示分享按钮', async (t) => {
  const env = await startTestServer();
  t.after(() => env.close());
  const { api } = env;
  const auth = await devLogin(api, '没圈成');

  const session = await startSession(api, auth.token, 'walk');
  const finish = await api.ok('POST', `/sessions/${session.id}/finish`, {
    token: auth.token,
    body: { points: [] }
  });
  assert.equal(finish.result, 'rejected');
  assert.equal(finish.territoryId, null);

  const detail = await api.ok('GET', `/sessions/${session.id}`, { token: auth.token });
  assert.equal(detail.session.territoryId, null);
});
