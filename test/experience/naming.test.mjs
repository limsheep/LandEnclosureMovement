/**
 * 体验流程 · 领地命名与编年史（EXP-NAME-01 ~ EXP-NAME-05）
 *
 * 2.0 领地名片：2–8 字命名、7 天冷却、名字随整块划转保留、编年史公开。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { login, startServer } from '../lib/server.mjs';
import {
  assertAreaClose,
  bboxString,
  listTerritories,
  loopPoints,
  runSession
} from '../lib/track.mjs';

async function withServer(t) {
  const env = await startServer();
  t.after(async () => {
    await env.close();
  });
  return env;
}

function slowLoop(options = { width: 200, height: 150, spacing: 10 }) {
  return loopPoints(options, { speed: 3, dtMs: 3330 });
}

async function ownedTerritory(api, token) {
  await runSession(api, token, 'run', slowLoop());
  const map = await listTerritories(api, token, 'run', bboxString());
  return map.territories[0];
}

test('EXP-NAME-01 命名：2–8 字保存成功，revision 递增并写入编年史', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '命名测试');
  const territory = await ownedTerritory(api, user.token);
  assert.equal(territory.name, '');
  assert.equal(territory.revision, 1);

  const renamed = await api.ok('POST', `/territories/${territory.id}/name`, {
    token: user.token,
    body: { name: '  北门小环  ' }
  });
  assert.equal(renamed.territory.name, '北门小环');
  assert.equal(renamed.territory.id, territory.id);
  assert.equal(renamed.territory.lineageId, territory.lineageId);
  assert.equal(renamed.territory.revision, 2);
  assert.ok(Date.parse(renamed.territory.renamedAt) > 0);
  const event = renamed.territory.lineageEvents.find((item) => item.type === 'renamed');
  assert.ok(event);
  assert.equal(event.from, '');
  assert.equal(event.to, '北门小环');

  const detail = await api.ok('GET', `/territories/${territory.id}`, { token: user.token });
  assert.equal(detail.territory.name, '北门小环');
  const map = await listTerritories(api, user.token, 'run', bboxString());
  assert.equal(map.territories[0].name, '北门小环');
});

test('EXP-NAME-02 命名校验：2–8 字、去空格、类型与空值', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '命名校验');
  const territory = await ownedTerritory(api, user.token);

  for (const [label, name] of [
    ['1 字', '环'],
    ['9 字', '一二三四五六七八九'],
    ['空白', '   '],
    ['非字符串', 123]
  ]) {
    const result = await api.raw('POST', `/territories/${territory.id}/name`, {
      token: user.token,
      body: { name }
    });
    assert.equal(result.status, 400, label);
    assert.equal(result.body.error.code, 'INVALID_ARGUMENT', label);
  }

  // 2 字与 8 字边界：用不同账号与不同位置，避免覆盖与冷却互相影响。
  const boundaries = ['北门', '北门小环晨跑第八'];
  for (let index = 0; index < boundaries.length; index++) {
    const name = boundaries[index];
    const boundary = await login(api, `边界${name.length}字`);
    await runSession(api, boundary.token, 'run', slowLoop({
      x0: 3000 + index * 500,
      y0: 0,
      width: 200,
      height: 150,
      spacing: 10
    }));
    const map = await listTerritories(api, boundary.token, 'run', bboxString());
    const target = map.territories.find((item) => item.owner.id === boundary.user.id);
    assert.ok(target);
    const renamed = await api.ok('POST', `/territories/${target.id}/name`, {
      token: boundary.token,
      body: { name }
    });
    assert.equal(renamed.territory.name, name, `边界 ${name.length} 字`);
  }
});

test('EXP-NAME-03 命名权限：非本人 403，不存在 404，未登录 401', async (t) => {
  const { api } = await withServer(t);
  const owner = await login(api, '命名主人');
  const other = await login(api, '路过的人');
  const territory = await ownedTerritory(api, owner.token);

  const forbidden = await api.raw('POST', `/territories/${territory.id}/name`, {
    token: other.token,
    body: { name: '别人的地' }
  });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.body.error.code, 'FORBIDDEN');
  assert.equal(forbidden.body.error.message, '只能给自己的领地命名');

  const missing = await api.raw('POST', '/territories/not-found/name', {
    token: owner.token,
    body: { name: '不存在' }
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');

  const anonymous = await api.raw('POST', `/territories/${territory.id}/name`, {
    body: { name: '未登录' }
  });
  assert.equal(anonymous.status, 401);
});

test('EXP-NAME-04 改名冷却 7 天：立即改名 429，7 天后可再改', async (t) => {
  const { api } = await withServer(t);
  const user = await login(api, '改名冷却');
  const territory = await ownedTerritory(api, user.token);
  await api.ok('POST', `/territories/${territory.id}/name`, {
    token: user.token,
    body: { name: '第一次名字' }
  });

  const blocked = await api.raw('POST', `/territories/${territory.id}/name`, {
    token: user.token,
    body: { name: '第二次名字' }
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'RENAME_COOLDOWN');
  assert.equal(blocked.body.error.message, '领地改名冷却中，7 天后可再改');

  // 同名保存是幂等操作，不受冷却影响。
  const same = await api.raw('POST', `/territories/${territory.id}/name`, {
    token: user.token,
    body: { name: '第一次名字' }
  });
  assert.equal(same.status, 200);
  assert.equal(same.body.territory.revision, 2);

  const realNow = Date.now;
  Date.now = () => realNow() + 8 * 24 * 60 * 60 * 1000;
  let later;
  try {
    later = await api.ok('POST', `/territories/${territory.id}/name`, {
      token: user.token,
      body: { name: '第二次名字' }
    });
  } finally {
    Date.now = realNow;
  }
  assert.equal(later.territory.name, '第二次名字');
  assert.equal(later.territory.revision, 3);
});

test('EXP-NAME-05 整块划转保留名字，新主人与公众都能看到编年史', async (t) => {
  const { api } = await withServer(t);
  const alice = await login(api, '命名的原主');
  const bob = await login(api, '夺取者');
  const watcher = await login(api, '围观者');
  const territory = await ownedTerritory(api, alice.token);
  await api.ok('POST', `/territories/${territory.id}/name`, {
    token: alice.token,
    body: { name: '湖心岛' }
  });

  const { finish } = await runSession(api, bob.token, 'run', slowLoop());
  assert.equal(finish.transferredWholeCount, 1);

  const publicDetail = await api.ok('GET', `/territories/${territory.id}`, {
    token: watcher.token
  });
  assert.equal(publicDetail.territory.name, '湖心岛');
  assert.equal(publicDetail.territory.owner.id, bob.user.id);
  assert.ok(publicDetail.territory.revision >= 3);
  const types = publicDetail.territory.lineageEvents.map((event) => event.type);
  assert.ok(types.includes('renamed'));
  assert.ok(types.includes('created') || types.includes('transferred'));
  assertAreaClose(publicDetail.territory.areaM2, 30000, 0.03);

  // 编年史要能说出「谁」：改名者、划转前后主人、创建者都要有昵称
  const renamed = publicDetail.territory.lineageEvents.find((event) => event.type === 'renamed');
  assert.equal(renamed.nickname, '命名的原主', '改名事件要带改名者昵称');
  const transferred = publicDetail.territory.lineageEvents.find((event) => event.type === 'transferred');
  if (transferred) {
    assert.ok(transferred.fromNickname.length > 0, '划转事件要带前主人昵称');
    assert.equal(transferred.toNickname, '夺取者', '划转事件要带新主人昵称');
  }
  const created = publicDetail.territory.lineageEvents.find((event) => event.type === 'created');
  if (created) {
    assert.ok(created.nickname.length > 0, '首次落印要带创建者昵称');
  }
});
