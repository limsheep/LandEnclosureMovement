import test from 'node:test';
import assert from 'node:assert/strict';
import { constants as cryptoConstants, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApiError } from '../src/errors.js';
import { createHuaweiAuth, huaweiConfigFromEnv } from '../src/huawei.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const { privateKey: otherPrivateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'test-kid',
  alg: 'RS256',
  use: 'sig'
};

function base64url(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function makeToken(payload, options = {}) {
  const key = options.privateKey ?? privateKey;
  const header = {
    alg: options.alg ?? 'RS256',
    typ: 'JWT',
    kid: options.kid ?? 'test-kid'
  };
  const signingInput = `${base64url(header)}.${base64url(payload)}`;
  if (header.alg === 'none') {
    return `${signingInput}.`;
  }
  const signature = sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), key).toString('base64url');
  return `${signingInput}.${signature}`;
}

function makePs256Token(payload) {
  const header = { alg: 'PS256', typ: 'JWT', kid: 'test-kid' };
  const signingInput = `${base64url(header)}.${base64url(payload)}`;
  const signature = sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: privateKey,
    padding: cryptoConstants.RSA_PKCS1_PSS_PADDING,
    saltLength: cryptoConstants.RSA_PSS_SALTLEN_DIGEST
  }).toString('base64url');
  return `${signingInput}.${signature}`;
}

function basePayload(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: 'https://accounts.huawei.com',
    aud: 'client-123',
    sub: 'huawei-sub-001',
    iat: now - 10,
    exp: now + 600,
    ...overrides
  };
}

function config(overrides = {}) {
  return {
    clientId: 'client-123',
    clientSecret: '',
    issuer: 'https://accounts.huawei.com',
    jwksUri: 'https://jwks.test/certs',
    tokenEndpoint: 'https://token.test/oauth2/v3/token',
    redirectUri: '',
    timeoutMs: 1000,
    ...overrides
  };
}

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    }
  };
}

function jwksFetch(counter) {
  return async (url) => {
    if (url === 'https://jwks.test/certs') {
      counter.calls++;
      return response({ keys: [jwk] });
    }
    throw new Error('unexpected fetch ' + url);
  };
}

function expectAuthError(promise, status = 401) {
  return assert.rejects(promise, (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, status);
    return true;
  });
}

test('HUAWEI_CLIENT_SECRET_FILE：从 600 文件读取 client secret', () => {
  const file = path.join(os.tmpdir(), `le-huawei-secret-${process.pid}.txt`);
  fs.writeFileSync(file, 'file-secret\n', { mode: 0o600 });
  try {
    const cfg = huaweiConfigFromEnv({
      HUAWEI_CLIENT_ID: 'client-123',
      HUAWEI_CLIENT_SECRET_FILE: file
    });
    assert.equal(cfg.clientSecret, 'file-secret');
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('华为 idToken：RS256 验签通过，返回稳定 openId', async () => {
  const counter = { calls: 0 };
  const auth = createHuaweiAuth(config(), { fetchImpl: jwksFetch(counter) });
  const idToken = makeToken(basePayload());
  const result = await auth.authenticate({ code: 'code-1', idToken });
  assert.equal(result.openId, 'huawei:huawei-sub-001');
  assert.equal(counter.calls, 1);
});

test('华为 idToken：PS256 验签通过', async () => {
  const counter = { calls: 0 };
  const auth = createHuaweiAuth(config(), { fetchImpl: jwksFetch(counter) });
  const result = await auth.authenticate({
    code: 'code-ps',
    idToken: makePs256Token(basePayload({ sub: 'huawei-ps-sub' }))
  });
  assert.equal(result.openId, 'huawei:huawei-ps-sub');
});

test('华为 idToken：JWKS 公钥缓存，多次校验不重复拉取', async () => {
  const counter = { calls: 0 };
  const auth = createHuaweiAuth(config(), { fetchImpl: jwksFetch(counter) });
  await auth.authenticate({ code: 'code-1', idToken: makeToken(basePayload()) });
  await auth.authenticate({ code: 'code-2', idToken: makeToken(basePayload({ sub: 'huawei-sub-002' })) });
  assert.equal(counter.calls, 1);
});

test('华为 idToken：错误签名、alg=none、错误 aud/iss、过期都拒绝', async () => {
  const counter = { calls: 0 };
  const auth = createHuaweiAuth(config(), { fetchImpl: jwksFetch(counter) });

  await expectAuthError(auth.authenticate({
    code: 'c',
    idToken: makeToken(basePayload(), { privateKey: otherPrivateKey })
  }));
  await expectAuthError(auth.authenticate({
    code: 'c',
    idToken: makeToken(basePayload(), { alg: 'none' })
  }));
  await expectAuthError(auth.authenticate({
    code: 'c',
    idToken: makeToken(basePayload({ aud: 'other-client' }))
  }));
  await expectAuthError(auth.authenticate({
    code: 'c',
    idToken: makeToken(basePayload({ iss: 'https://evil.example.com' }))
  }));
  await expectAuthError(auth.authenticate({
    code: 'c',
    idToken: makeToken(basePayload({ exp: Math.floor(Date.now() / 1000) - 3600 }))
  }));
  await expectAuthError(auth.authenticate({ code: 'c', idToken: '' }));
});

test('华为 idToken：缺少 kid / 未知 kid 不复用别的公钥', async () => {
  const counter = { calls: 0 };
  const auth = createHuaweiAuth(config(), { fetchImpl: jwksFetch(counter) });
  await expectAuthError(auth.authenticate({
    code: 'c',
    idToken: makeToken(basePayload(), { kid: 'unknown-kid' })
  }));
  // 未知 kid 会触发一次强制刷新，仍找不到就失败。
  assert.equal(counter.calls, 2);
});

test('配置 client_secret 时用 code 换 id_token，并校验换回来的 token', async () => {
  let tokenBody = '';
  const idToken = makeToken(basePayload());
  const fetchImpl = async (url, options) => {
    if (url === 'https://jwks.test/certs') {
      return response({ keys: [jwk] });
    }
    if (url === 'https://token.test/oauth2/v3/token') {
      tokenBody = options.body;
      return response({ id_token: idToken, access_token: 'access' });
    }
    throw new Error('unexpected fetch ' + url);
  };
  const auth = createHuaweiAuth(config({ clientSecret: 'secret-1' }), { fetchImpl });
  const result = await auth.authenticate({ code: 'auth-code-1', idToken: 'ignored' });
  assert.equal(result.openId, 'huawei:huawei-sub-001');
  assert.match(tokenBody, /grant_type=authorization_code/);
  assert.match(tokenBody, /code=auth-code-1/);
  assert.match(tokenBody, /client_id=client-123/);
  assert.match(tokenBody, /client_secret=secret-1/);
});

test('华为 idToken：只有 idToken 没有授权码也能登录', async () => {
  const counter = { calls: 0 };
  const auth = createHuaweiAuth(config(), { fetchImpl: jwksFetch(counter) });
  const result = await auth.authenticate({ idToken: makeToken(basePayload({ sub: 'huawei-直接换' })) });
  assert.equal(result.openId, 'huawei:huawei-直接换');
});

test('华为 idToken：授权码与 idToken 都没有时说清楚缺什么', async () => {
  const auth = createHuaweiAuth(config(), { fetchImpl: jwksFetch({ calls: 0 }) });
  await assert.rejects(auth.authenticate({}), (error) => {
    assert.ok(error instanceof ApiError);
    assert.ok(error.message.includes('缺少华为账号授权码或 ID Token'));
    return true;
  });
});

test('配置 client_secret 时只给 idToken 不给 code，提示缺授权码而不是去校验 token', async () => {
  let exchanged = 0;
  const auth = createHuaweiAuth(config({ clientSecret: 'secret-1' }), {
    fetchImpl: async (url) => {
      exchanged++;
      throw new Error('unexpected fetch ' + url);
    }
  });
  await assert.rejects(
    auth.authenticate({ idToken: makeToken(basePayload()) }),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.ok(error.message.includes('缺少华为账号授权码'));
      return true;
    }
  );
  assert.equal(exchanged, 0, '没有授权码就不该去换 token');
});

test('华为校验服务不可用时返回 503，而不是放行', async () => {
  const auth = createHuaweiAuth(config(), {
    fetchImpl: async () => {
      throw new Error('network down');
    }
  });
  await expectAuthError(auth.authenticate({
    code: 'c',
    idToken: makeToken(basePayload())
  }), 503);
});

test('多客户端：鸿蒙与安卓两个 AGC 应用，code 换 token 逐个 client 试到命中', async () => {
  const idToken = makeToken(basePayload({ aud: '120144523', sub: 'huawei-android' }));
  const seen = [];
  const fetchImpl = async (url, options) => {
    if (url === 'https://jwks.test/certs') {
      return response({ keys: [jwk] });
    }
    if (url === 'https://token.test/oauth2/v3/token') {
      const body = String(options.body);
      seen.push(body);
      if (body.includes('client_id=harmony-app')) {
        return response({ error: '1101', error_description: 'invalid code' }, 400);
      }
      return response({ id_token: idToken, access_token: 'access' });
    }
    throw new Error('unexpected fetch ' + url);
  };
  const auth = createHuaweiAuth({
    ...config({ clientId: 'harmony-app', clientSecret: 'secret-h' }),
    clients: [
      { clientId: 'harmony-app', clientSecret: 'secret-h', redirectUri: '' },
      {
        clientId: '120144523',
        clientSecret: 'secret-a',
        redirectUri: 'com.huawei.apps.120144523:/oauth2redirect'
      }
    ]
  }, { fetchImpl });
  const result = await auth.authenticate({ code: 'android-code' });
  assert.equal(result.openId, 'huawei:huawei-android');
  assert.equal(seen.length, 2, '两个 client 各试一次');
  assert.match(seen[1], /client_id=120144523/);
  assert.match(seen[1], /redirect_uri=com\.huawei\.apps\.120144523%3A%2Foauth2redirect/);
});

test('client_secret 无效时退回公共客户端（不带 secret）再换一次', async () => {
  const idToken = makeToken(basePayload({ sub: 'huawei-public' }));
  const bodies = [];
  const fetchImpl = async (url, options) => {
    if (url === 'https://jwks.test/certs') {
      return response({ keys: [jwk] });
    }
    if (url === 'https://token.test/oauth2/v3/token') {
      const body = String(options.body);
      bodies.push(body);
      if (body.includes('client_secret=')) {
        return response({ error: '1203', error_description: 'invalid client_secret' }, 400);
      }
      return response({ id_token: idToken, access_token: 'access' });
    }
    throw new Error('unexpected fetch ' + url);
  };
  const auth = createHuaweiAuth(config({ clientSecret: 'wrong-secret' }), { fetchImpl });
test('PKCE：带 codeVerifier 时请求体里真的带上 code_verifier，且先试公共客户端写法', async () => {
  const idToken = makeToken(basePayload({ sub: 'huawei-pkce' }));
  const bodies = [];
  const fetchImpl = async (url, options) => {
    if (url === 'https://jwks.test/certs') {
      return response({ keys: [jwk] });
    }
    if (url === 'https://token.test/oauth2/v3/token') {
      bodies.push(String(options.body));
      return response({ id_token: idToken, access_token: 'access' });
    }
    throw new Error('unexpected fetch ' + url);
  };
  const auth = createHuaweiAuth(config({ clientSecret: 'some-secret' }), { fetchImpl });
  const verifier = 'v'.repeat(64);
  const result = await auth.authenticate({ code: 'code-pkce', codeVerifier: verifier });
  assert.equal(result.openId, 'huawei:huawei-pkce');
  assert.equal(bodies.length, 1);
  assert.ok(bodies[0].includes('code_verifier=' + verifier));
  assert.equal(bodies[0].includes('client_secret='), false);
});  const result = await auth.authenticate({ code: 'code-public' });
  assert.equal(result.openId, 'huawei:huawei-public');
  assert.equal(bodies.length, 2);
  assert.match(bodies[0], /client_secret=wrong-secret/);
  assert.equal(bodies[1].includes('client_secret='), false);
});
test('多客户端：只验 idToken 时，任一客户端 aud 都接受，陌生 aud 拒绝', async () => {
  const auth = createHuaweiAuth({
    ...config({ clientId: 'harmony-app' }),
    clients: [{ clientId: 'harmony-app' }, { clientId: '120144523' }]
  }, { fetchImpl: jwksFetch({ calls: 0 }) });
  const okResult = await auth.authenticate({
    idToken: makeToken(basePayload({ aud: '120144523', sub: 'android-only' }))
  });
  assert.equal(okResult.openId, 'huawei:android-only');
  await expectAuthError(auth.authenticate({
    idToken: makeToken(basePayload({ aud: 'unknown-app' }))
  }));
});
