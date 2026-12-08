/**
 * 华为账号登录校验（Account Kit / OpenID Connect）。
 *
 * 两条路径，都要求真实的签名与 claims 校验：
 * 1. 配置了 HUAWEI_CLIENT_SECRET：用 authorization code 调华为 token 接口换
 *    id_token，再校验 id_token；这样能确认 code 属于本应用。
 * 2. 没有 client_secret：直接校验客户端上传的 id_token（JWKS 公钥验签 +
 *    iss/aud/exp/sub）。这是 Account Kit 文档允许的本地验证方式。
 *
 * 绝不使用“只 base64 解码 payload”的旧实现，也不再接受无签名 idToken。
 *
 * 参考：
 * - ID Token iss 固定为 https://accounts.huawei.com
 * - JWKS: https://oauth-login.cloud.huawei.com/oauth2/v3/certs
 * - Token: https://oauth-login.cloud.huawei.com/oauth2/v3/token
 */

import { constants as cryptoConstants, createPublicKey, verify as cryptoVerify } from 'node:crypto';
import fs from 'node:fs';
import { ApiError } from './errors.js';

const DEFAULT_CLIENT_ID = '6917623325908891395';
const DEFAULT_ISSUER = 'https://accounts.huawei.com';
const DEFAULT_JWKS_URI = 'https://oauth-login.cloud.huawei.com/oauth2/v3/certs';
const DEFAULT_TOKEN_ENDPOINT = 'https://oauth-login.cloud.huawei.com/oauth2/v3/token';
const JWKS_TTL_MS = 60 * 60 * 1000;
const CLOCK_SKEW_S = 60;

function readSecret(env, directKey = 'HUAWEI_CLIENT_SECRET', fileKey = 'HUAWEI_CLIENT_SECRET_FILE') {
  const direct = (env[directKey] ?? '').trim();
  if (direct.length > 0) {
    return direct;
  }
  const file = (env[fileKey] ?? '').trim();
  if (file.length === 0) {
    return '';
  }
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
}

/**
 * 一个客户端 = 一套 OAuth 凭据。鸿蒙端与安卓端是两个 AGC 应用，
 * authorize 的 client_id 不同，换 id_token 时必须用同一套 client_id/secret，
 * 所以这里支持配置多个客户端，code 换 token 时逐个尝试。
 */
export function huaweiConfigFromEnv(env = process.env) {
  const timeoutValue = Number(env.HUAWEI_TIMEOUT_MS ?? 8000);
  const primary = {
    clientId: (env.HUAWEI_CLIENT_ID || DEFAULT_CLIENT_ID).trim(),
    clientSecret: readSecret(env),
    redirectUri: (env.HUAWEI_REDIRECT_URI ?? '').trim()
  };
  const clients = [primary];
  const androidId = (env.HUAWEI_ANDROID_CLIENT_ID ?? '').trim();
  if (androidId.length > 0) {
    // 安卓端 authorize 用的 client_id 是 AGC 应用的 app_id，而换 token 时
    // 有些 AGC 项目要求用 oauth_client 的 client_id，两者可以不同：
    // audiences 里额外记下 authorize 用的 id，供 id_token 的 aud 校验。
    const audience = (env.HUAWEI_ANDROID_AUDIENCE ?? '').trim();
    const audiences = audience.length > 0 && audience !== androidId ? [androidId, audience] : [androidId];
    clients.push({
      clientId: androidId,
      clientSecret: readSecret(env, 'HUAWEI_ANDROID_CLIENT_SECRET', 'HUAWEI_ANDROID_CLIENT_SECRET_FILE'),
      redirectUri: (env.HUAWEI_ANDROID_REDIRECT_URI ?? '').trim(),
      audiences
    });
  }
  return {
    clientId: primary.clientId,
    clientSecret: primary.clientSecret,
    clients,
    issuer: (env.HUAWEI_ISSUER || DEFAULT_ISSUER).trim(),
    jwksUri: (env.HUAWEI_JWKS_URI || DEFAULT_JWKS_URI).trim(),
    tokenEndpoint: (env.HUAWEI_TOKEN_ENDPOINT || DEFAULT_TOKEN_ENDPOINT).trim(),
    redirectUri: primary.redirectUri,
    timeoutMs: Number.isFinite(timeoutValue) && timeoutValue > 0 ? timeoutValue : 8000
  };
}

function authFailed(message = '华为账号校验没有通过') {
  return new ApiError(401, 'AUTH_FAILED', message);
}

function authUnavailable(message = '华为账号校验服务暂时不可用') {
  return new ApiError(503, 'AUTH_UNAVAILABLE', message);
}

function decodeJsonSegment(segment) {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const parsed = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function createHuaweiAuth(config, deps = {}) {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const now = deps.now ?? (() => Date.now());
  const timeoutMs = config.timeoutMs ?? 8000;
  let jwksCache = null; // { keys, fetchedAt }
  let jwksPending = null;

  /** 失败原因只写非敏感字段（alg/kid/iss/aud/exp），不写 token、sub。 */
  function reject(reason) {
    console.warn('[huawei] reject: ' + reason);
    throw authFailed();
  }

  function signal() {
    return typeof AbortSignal !== 'undefined' && AbortSignal.timeout
      ? AbortSignal.timeout(timeoutMs)
      : undefined;
  }

  async function fetchJwks(force) {
    if (!force && jwksCache !== null && now() - jwksCache.fetchedAt < JWKS_TTL_MS) {
      return jwksCache.keys;
    }
    if (jwksPending !== null) {
      return jwksPending;
    }
    jwksPending = (async () => {
      try {
        const response = await fetchImpl(config.jwksUri, {
          method: 'GET',
          headers: { accept: 'application/json' },
          signal: signal()
        });
        if (!response || !response.ok) {
          throw new Error('JWKS status ' + (response ? response.status : 'none'));
        }
        const body = await response.json();
        const keys = Array.isArray(body.keys)
          ? body.keys.filter((key) => key && key.kty === 'RSA' && typeof key.kid === 'string')
          : [];
        if (keys.length === 0) {
          throw new Error('JWKS empty');
        }
        jwksCache = { keys, fetchedAt: now() };
        return keys;
      } catch (error) {
        // 网络抖动时允许继续使用上一次成功拉取、尚未过期的公钥。
        if (!force && jwksCache !== null) {
          return jwksCache.keys;
        }
        console.warn('[huawei] jwks fetch failed: ' + (error instanceof Error ? error.message : String(error)));
        throw authUnavailable();
      } finally {
        jwksPending = null;
      }
    })();
    return jwksPending;
  }

  async function resolveKey(kid) {
    let keys = await fetchJwks(false);
    let jwk = keys.find((key) => key.kid === kid);
    if (!jwk) {
      // 华为会轮换公钥：本地没有 kid 时强制刷新一次。
      keys = await fetchJwks(true);
      jwk = keys.find((key) => key.kid === kid);
    }
    if (!jwk) {
      reject('kid not found ' + kid);
    }
    try {
      return createPublicKey({ key: jwk, format: 'jwk' });
    } catch {
      reject('jwk createPublicKey failed kid=' + kid);
    }
  }

  async function verifyIdToken(idToken, allowedClientIds = null) {
    if (typeof idToken !== 'string' || idToken.length === 0) {
      throw authFailed('缺少华为账号 ID Token');
    }
    const parts = idToken.split('.');
    if (parts.length !== 3) {
      throw authFailed();
    }
    const header = decodeJsonSegment(parts[0]);
    const payload = decodeJsonSegment(parts[1]);
    if (header === null || payload === null) {
      throw authFailed();
    }
    if (header.alg !== 'RS256' && header.alg !== 'PS256') {
      reject('unsupported alg=' + header.alg);
    }
    if (typeof header.kid !== 'string' || header.kid.length === 0) {
      reject('missing kid');
    }
    const key = await resolveKey(header.kid);
    const signingInput = Buffer.from(parts[0] + '.' + parts[1], 'utf8');
    let signature;
    try {
      signature = Buffer.from(parts[2], 'base64url');
    } catch {
      throw authFailed();
    }
    let valid = false;
    try {
      if (header.alg === 'RS256') {
        // RSASSA-PKCS1-v1_5：Node 默认按 PKCS1 padding 处理 RSA + sha256。
        valid = cryptoVerify('sha256', signingInput, key, signature);
      } else {
        // PS256：RSASSA-PSS，盐长度取摘要长度。注意第二个参数是摘要名 'sha256'，
        // 不是 'RSA-PSS'（后者会被 Node 当成 digest 而抛 ERR_CRYPTO_INVALID_DIGEST）。
        valid = cryptoVerify('sha256', signingInput, {
          key,
          padding: cryptoConstants.RSA_PKCS1_PSS_PADDING,
          saltLength: cryptoConstants.RSA_PSS_SALTLEN_DIGEST
        }, signature);
      }
    } catch {
      valid = false;
    }
    if (!valid) {
      reject('signature invalid alg=' + header.alg + ' kid=' + header.kid);
    }

    const nowSeconds = Math.floor(now() / 1000);
    if (payload.iss !== config.issuer) {
      reject('iss=' + payload.iss);
    }
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const expected = Array.isArray(allowedClientIds) && allowedClientIds.length > 0
      ? allowedClientIds
      : [config.clientId];
    if (!audiences.some((aud) => expected.includes(aud))) {
      reject('aud=' + JSON.stringify(payload.aud) + ' expected=' + expected.join(','));
    }
    if (typeof payload.exp !== 'number' || payload.exp < nowSeconds - CLOCK_SKEW_S) {
      reject('expired exp=' + payload.exp + ' now=' + nowSeconds);
    }
    if (typeof payload.iat === 'number' && payload.iat > nowSeconds + CLOCK_SKEW_S) {
      reject('iat in future iat=' + payload.iat + ' now=' + nowSeconds);
    }
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      reject('missing sub');
    }
    return payload;
  }

  async function postToken(params) {
    let response;
    try {
      response = await fetchImpl(config.tokenEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: signal()
      });
    } catch {
      throw authUnavailable();
    }
    let text = '';
    let textFailed = false;
    try {
      text = await response.text();
    } catch {
      text = '';
      textFailed = true;
    }
    let data = null;
    if (text.length > 0) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (data === null && typeof response.json === 'function') {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }
    if (!response || !response.ok) {
      const detail = data === null
        ? ''
        : String(data.error ?? '') + ' ' + String(data.error_description ?? '');
      return { ok: false, status: response ? response.status : 'none', detail: detail.trim() };
    }
    if (data === null && textFailed && typeof response.json === 'function') {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }
    return { ok: true, status: response.status, detail: '', data };
  }

  async function exchangeCode(code, client, codeVerifier = '') {
    if (typeof code !== 'string' || code.length === 0) {
      throw authFailed('缺少华为账号授权码');
    }
    const base = { grant_type: 'authorization_code', code, client_id: client.clientId };
    // PKCE：华为对移动端 OAuth 客户端要求 code_verifier 与授权时的 code_challenge 配成一对。
    if (codeVerifier.length > 0) {
      base.code_verifier = codeVerifier;
    }
    if (client.redirectUri.length > 0) {
      base.redirect_uri = client.redirectUri;
    }
    // 先按「机密客户端」带 secret 换；新版 AGC 不再暴露 Android 应用的
    // App secret，如果华为把移动端 OAuth 客户端当公共客户端处理，去掉
    // client_secret 也能换到 id_token，所以失败一次后再试无 secret 的请求。
    const attempts = [];
    const withSecret = Object.assign({}, base, { client_secret: client.clientSecret });
    const withoutSecret = Object.assign({}, base);
    // 带 code_verifier（PKCE）时先试公共客户端写法：华为对移动端 OAuth 客户端
    // 要求 code_verifier，配错的 client_secret 反而会先报 1203。
    if (codeVerifier.length > 0) {
      attempts.push(withoutSecret);
      if ((client.clientSecret ?? '').length > 0) {
        attempts.push(withSecret);
      }
    } else {
      if ((client.clientSecret ?? '').length > 0) {
        attempts.push(withSecret);
      }
      attempts.push(withoutSecret);
    }
    let lastFailure = { status: 'none', detail: '' };
    for (const params of attempts) {
      const result = await postToken(new URLSearchParams(params));
      if (result.ok) {
        const data = result.data;
        if (!data || typeof data.id_token !== 'string' || data.id_token.length === 0) {
          throw authFailed();
        }
        if (params.client_secret === undefined) {
          console.warn('[huawei] token exchange ok without client_secret');
        }
        return data.id_token;
      }
      lastFailure = result;
      console.warn('[huawei] token exchange failed: status=' + result.status + ' ' + result.detail +
        (params.client_secret === undefined ? ' (no secret)' : ''));
      if (!/1203/.test(result.detail)) {
        break;
      }
    }
    console.warn('[huawei] token exchange gave up: status=' + lastFailure.status + ' ' + lastFailure.detail);
    throw authFailed('华为账号授权码校验没有通过');
  }
  return {
    /**
     * @param {{ code: string, idToken?: string }} input
     * @returns {Promise<{ openId: string }>}
     */
    async authenticate(input) {
      const code = typeof input?.code === 'string' ? input.code : '';
      const codeVerifier = typeof input?.codeVerifier === 'string' ? input.codeVerifier : '';
      let idToken = typeof input?.idToken === 'string' ? input.idToken : '';
      const clients = Array.isArray(config.clients) && config.clients.length > 0
        ? config.clients
        : [{ clientId: config.clientId, clientSecret: config.clientSecret, redirectUri: config.redirectUri }];
      const exchangers = clients.filter((client) => (client.clientSecret ?? '').length > 0);
      if (exchangers.length > 0) {
        if (code.length === 0) {
          throw authFailed('缺少华为账号授权码');
        }
        // 鸿蒙与安卓是两个 AGC 应用，code 绑定发起 authorize 的 client_id，
        // 这里逐个客户端试，第一个换到 id_token 的即命中。
        idToken = '';
        let failure = null;
        for (const client of exchangers) {
          try {
            idToken = await exchangeCode(code, client, codeVerifier);
            failure = null;
            break;
          } catch (error) {
            failure = error;
          }
        }
        if (idToken.length === 0) {
          throw failure ?? authFailed('华为账号授权码校验没有通过');
        }
      }
      if (idToken.length === 0 && code.length === 0) {
        throw authFailed('缺少华为账号授权码或 ID Token');
      }
      const audiences = [];
      for (const client of clients) {
        const list = Array.isArray(client.audiences) && client.audiences.length > 0
          ? client.audiences
          : [client.clientId];
        for (const audience of list) {
          if (!audiences.includes(audience)) {
            audiences.push(audience);
          }
        }
      }
      const payload = await verifyIdToken(idToken, audiences);
      return { openId: 'huawei:' + payload.sub };
    }
  };
}
