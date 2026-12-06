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

function readSecret(env) {
  const direct = (env.HUAWEI_CLIENT_SECRET ?? '').trim();
  if (direct.length > 0) {
    return direct;
  }
  const file = (env.HUAWEI_CLIENT_SECRET_FILE ?? '').trim();
  if (file.length === 0) {
    return '';
  }
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
}

export function huaweiConfigFromEnv(env = process.env) {
  const timeoutValue = Number(env.HUAWEI_TIMEOUT_MS ?? 8000);
  return {
    clientId: (env.HUAWEI_CLIENT_ID || DEFAULT_CLIENT_ID).trim(),
    clientSecret: readSecret(env),
    issuer: (env.HUAWEI_ISSUER || DEFAULT_ISSUER).trim(),
    jwksUri: (env.HUAWEI_JWKS_URI || DEFAULT_JWKS_URI).trim(),
    tokenEndpoint: (env.HUAWEI_TOKEN_ENDPOINT || DEFAULT_TOKEN_ENDPOINT).trim(),
    redirectUri: (env.HUAWEI_REDIRECT_URI ?? '').trim(),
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

  async function verifyIdToken(idToken) {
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
    if (!audiences.includes(config.clientId)) {
      reject('aud=' + JSON.stringify(payload.aud) + ' expected=' + config.clientId);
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

  async function exchangeCode(code) {
    if (typeof code !== 'string' || code.length === 0) {
      throw authFailed('缺少华为账号授权码');
    }
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret
    });
    if (config.redirectUri.length > 0) {
      body.set('redirect_uri', config.redirectUri);
    }
    let response;
    try {
      response = await fetchImpl(config.tokenEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: signal()
      });
    } catch {
      throw authUnavailable();
    }
    if (!response || !response.ok) {
      let detail = '';
      try {
        const text = await response.text();
        const parsed = JSON.parse(text);
        detail = String(parsed.error ?? '') + ' ' + String(parsed.error_description ?? '');
      } catch {
        detail = '';
      }
      console.warn('[huawei] token exchange failed: status=' +
        (response ? response.status : 'none') + ' ' + detail.trim());
      throw authFailed('华为账号授权码校验没有通过');
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw authFailed();
    }
    if (!data || typeof data.id_token !== 'string' || data.id_token.length === 0) {
      throw authFailed();
    }
    return data.id_token;
  }

  return {
    /**
     * @param {{ code: string, idToken?: string }} input
     * @returns {Promise<{ openId: string }>}
     */
    async authenticate(input) {
      const code = typeof input?.code === 'string' ? input.code : '';
      let idToken = typeof input?.idToken === 'string' ? input.idToken : '';
      if (config.clientSecret.length > 0) {
        if (code.length === 0) {
          throw authFailed('缺少华为账号授权码');
        }
        idToken = await exchangeCode(code);
      }
      if (idToken.length === 0 && code.length === 0) {
        throw authFailed('缺少华为账号授权码或 ID Token');
      }
      const payload = await verifyIdToken(idToken);
      return { openId: 'huawei:' + payload.sub };
    }
  };
}
