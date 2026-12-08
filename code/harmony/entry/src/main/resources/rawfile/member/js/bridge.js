/**
 * 会员 H5 与原生容器之间唯一的通道。
 *
 * 3.0 鸿蒙桥使用 requestId + window.H5ProResolve 回调：
 *   native.call(requestId, method, argsJson) -> '{"pending":true}'
 *   native 完成后执行 window.H5ProResolve(requestId, '{"ok":true,"data":...}')
 *
 * 保留同步返回值兼容：若原生直接返回 JSON，则按旧协议解析。
 * 浏览器预览没有原生桥，落到 mock。
 */
const mock = window.H5Mock;

// Android WebView 使用 file:// 加载 H5，没有 H5Pro；用 token + api 走同源 HTTP。
// token 只在本地 URL 中出现，不写日志、不落盘。
const bootParams = new URLSearchParams(window.location.search);
const webToken = bootParams.get('token') || '';
const webApi = (bootParams.get('api') || '').replace(/\/+$/, '');
const webMode = Boolean(webToken && webApi);

async function webCall(method, args = {}) {
  if (method === 'purchase.start') {
    throw new BridgeError('IAP_UNAVAILABLE', 'Android 收银台尚未接通，请使用鸿蒙版验证');
  }
  if (method === 'nav.back') {
    window.history.back();
    return { ok: true };
  }
  if (method === 'toast') {
    return { ok: true };
  }
  const path = method === 'member.get'
    ? String(args.path || '/member')
    : (method === 'member.post' ? String(args.path || '') : '');
  if (!path) throw new BridgeError('BAD_REQUEST', '缺少接口路径');
  const response = await fetch(webApi + path, {
    method: method === 'member.post' ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${webToken}`,
      'Content-Type': 'application/json'
    },
    body: method === 'member.post' ? JSON.stringify(args.body || {}) : undefined
  });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { throw new BridgeError('BAD_JSON', '服务端返回异常'); }
  if (!response.ok || (body && body.error)) {
    throw new BridgeError(body?.error?.code || 'HTTP_ERROR', body?.error?.message || `请求失败 (${response.status})`);
  }
  return body;
}

class BridgeError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BridgeError';
    this.code = code || 'BRIDGE_ERROR';
  }
}

function nativeBridge() {
  if (typeof window === 'undefined') {
    return null;
  }
  const candidate = window.H5ProNative ?? window.H5Pro;
  return candidate && typeof candidate.call === 'function' ? candidate : null;
}

function parse(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw === 'object') {
    return raw;
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new BridgeError('BRIDGE_BAD_JSON', '原生返回的不是 JSON');
  }
}

const native = nativeBridge();
const pending = new Map();
let seq = 0;

if (typeof window !== 'undefined') {
  window.H5ProResolve = (requestId, payload) => {
    const entry = pending.get(requestId);
    if (!entry) return;
    pending.delete(requestId);
    clearTimeout(entry.timer);
    try {
      entry.resolve(parse(payload));
    } catch (error) {
      entry.reject(error);
    }
  };
}

window.H5Bridge = {
  BridgeError,
  Bridge: {
  isMock: native === null && !webMode,

  async call(method, args = {}) {
    if (webMode) {
      return webCall(method, args);
    }
    if (native === null) {
      return mock.call(method, args);
    }
    let raw;
    try {
      const requestId = `h5-${Date.now()}-${++seq}`;
      const result = parse(native.call(requestId, method, JSON.stringify(args)));
      if (result && result.pending) {
        const body = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            pending.delete(requestId);
            reject(new BridgeError('BRIDGE_TIMEOUT', '原生响应超时'));
          }, 20000);
          pending.set(requestId, { resolve, reject, timer });
        });
        if (body && body.error) {
          throw new BridgeError(body.error.code, body.error.message);
        }
        return body?.data ?? body;
      }
      raw = result;
    } catch (error) {
      if (error instanceof BridgeError) throw error;
      const code = error?.code ?? error?.error?.code ?? 'NATIVE_CALL_FAILED';
      const message = error?.message ?? error?.error?.message ?? '原生调用失败';
      throw new BridgeError(code, message);
    }
    const body = parse(raw);
    if (body && body.error) {
      throw new BridgeError(body.error.code, body.error.message);
    }
    return body?.data ?? body;
  }
  }
};
