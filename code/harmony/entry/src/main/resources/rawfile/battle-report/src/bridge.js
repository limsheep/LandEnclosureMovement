/**
 * 战报 H5 ↔ 原生 Bridge。
 *
 * 生产：window.BattleBridge（推荐）或 window.H5Pro.invoke。
 * 预览：没有原生时自动落到 BrowserBridge + mock 数据，方便设计验收。
 */

import { getMockBattle } from './mock-battle.js';
import { nodeToPng } from './capture.js';

export class BridgeError extends Error {
  constructor(code, message, cause) {
    super(message || code);
    this.name = 'BridgeError';
    this.code = code;
    this.cause = cause;
  }
}

function withTimeout(promise, timeoutMs, code) {
  if (!timeoutMs || timeoutMs <= 0) {
    return promise;
  }
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new BridgeError(code, 'Bridge timeout')), timeoutMs);
    })
  ]);
}

function callMethod(target, method, params, timeoutMs) {
  const flat = {
    'battle.get': 'getBattle',
    'battle.map': 'getMap',
    'capture.export': 'capturePage',
    'save.image': 'saveImage',
    'share.image': 'shareImage'
  };
  let payload = params;
  let fn = method.split('.').reduce((object, key) => object?.[key], target);
  if (typeof fn !== 'function' && flat[method]) {
    fn = target?.[flat[method]];
    if (typeof fn === 'function') {
      if (method === 'battle.get' || method === 'battle.map') {
        payload = params?.territoryId;
      } else if (method === 'capture.export') {
        payload = '';
      }
    }
  }
  if (typeof fn !== 'function') {
    return Promise.reject(new BridgeError('BRIDGE_METHOD_MISSING', `Missing ${method}`));
  }
  const normalize = (result) => {
    if (typeof result !== 'string') {
      return result;
    }
    if (method === 'capture.export') {
      return { dataUrl: result };
    }
    if (method === 'battle.get' || method === 'battle.map') {
      try {
        return JSON.parse(result);
      } catch {
        return result;
      }
    }
    return result;
  };
  try {
    return withTimeout(Promise.resolve(fn.call(target, payload)).then(normalize), timeoutMs, 'BRIDGE_TIMEOUT');
  } catch (error) {
    return Promise.reject(new BridgeError('BRIDGE_CALL_FAILED', error?.message, error));
  }
}
class NativeBridge {
  constructor(native) {
    this.native = native;
    this.isNative = true;
    this.mode = 'native';
  }

  async ready() {
    if (typeof this.native.ready === 'function') {
      return this.native.ready();
    }
    return { platform: 'native', containerVersion: '3.0.0' };
  }

  async getBattle(territoryId) {
    const result = await callMethod(this.native, 'battle.get', { territoryId }, 8000);
    if (!result) {
      throw new BridgeError('BATTLE_EMPTY', '战报数据为空');
    }
    return result;
  }

  async getMap(territoryId) {
    try {
      return await callMethod(this.native, 'battle.map', { territoryId }, 5000);
    } catch (error) {
      if (error.code === 'BRIDGE_METHOD_MISSING') {
        return null;
      }
      throw error;
    }
  }

  async export(options) {
    // Web 容器截不了自己的像素（componentSnapshot 对 Web 只拿到空图），
    // 所以优先在页面里用 nodeToPng 生成，原生 capturePage 只兜底没有节点的情况。
    if (options?.node) {
      const dataUrl = await nodeToPng(options.node, {
        cssWidth: options.cssWidth,
        cssHeight: options.cssHeight,
        exportWidth: options.width,
        exportHeight: options.height,
        scale: options.scale ?? 3,
        background: options.background ?? '#070a08'
      });
      if (!dataUrl) {
        throw new BridgeError('EXPORT_EMPTY', '导出结果为空');
      }
      return { dataUrl };
    }
    const result = await callMethod(this.native, 'capturePage', options, 12000);
    if (!result?.dataUrl) {
      throw new BridgeError('EXPORT_EMPTY', '导出结果为空');
    }
    return result;
  }

  async saveImage(dataUrl) {
    return callMethod(this.native, 'saveImage', JSON.stringify({ dataUrl }), 8000);
  }

  async shareImage(dataUrl, text) {
    return callMethod(this.native, 'shareImage', JSON.stringify({ dataUrl, text }), 10000);
  }

  async openNative(route) {
    return callMethod(this.native, 'openNative', { route }, 5000);
  }

  track(event, props = {}) {
    try {
      this.native.track?.(event, props);
    } catch {
      // 埋点不能阻断主流程
    }
  }
}

class H5ProBridge extends NativeBridge {
  constructor(h5pro) {
    super({
      ready: () => h5pro.invoke?.('ready', {}),
      battle: {
        get: ({ territoryId }) => h5pro.invoke('battle.get', { territoryId }),
        map: ({ territoryId }) => h5pro.invoke('battle.map', { territoryId })
      },
      capture: {
        export: (options) => h5pro.invoke('capturePage', options)
      },
      save: {
        image: ({ dataUrl }) => h5pro.invoke('saveImage', { dataUrl })
      },
      share: {
        image: ({ dataUrl, text }) => h5pro.invoke('shareImage', { dataUrl, text })
      },
      openNative: ({ route }) => h5pro.invoke('openNative', { route }),
      track: (event, props) => h5pro.invoke('track', { event, props })
    });
    this.mode = 'h5pro';
  }
}

export class BrowserBridge {
  constructor({ mock = true } = {}) {
    this.isNative = false;
    this.mock = mock;
    this.mode = mock ? 'mock' : 'browser';
    this.token = window.__BATTLE_TOKEN__ ?? null;
  }

  async ready() {
    return {
      platform: 'browser',
      containerVersion: 'preview',
      safeArea: { top: 0, bottom: 0 },
      theme: 'dark'
    };
  }

  async getBattle(territoryId) {
    if (this.mock) {
      return getMockBattle(territoryId || 'T-0042-7A');
    }
    const response = await fetch(`/v1/territories/${encodeURIComponent(territoryId)}`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {}
    });
    if (!response.ok) {
      throw new BridgeError(
        response.status === 404 ? 'BATTLE_NOT_FOUND' : 'BATTLE_LOAD_FAILED',
        `战报加载失败：${response.status}`
      );
    }
    return response.json();
  }

  async getMap() {
    return null;
  }

  async export(options) {
    if (!options?.node) {
      throw new BridgeError('EXPORT_NODE_MISSING', '浏览器导出缺少卡面节点');
    }
    const dataUrl = await nodeToPng(options.node, {
      cssWidth: options.cssWidth,
      cssHeight: options.cssHeight,
      exportWidth: options.width,
      exportHeight: options.height,
      scale: options.scale,
      background: options.background
    });
    return { dataUrl, width: options.width, height: options.height };
  }

  async saveImage(dataUrl) {
    downloadDataUrl(dataUrl, `battle-${Date.now()}.png`);
    return { saved: true, mode: 'download' };
  }

  async shareImage(dataUrl, text) {
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], `battle-${Date.now()}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text, title: '圈地运动 · 战报' });
      return { shared: true };
    }
    downloadDataUrl(dataUrl, `battle-${Date.now()}.png`);
    return { shared: false, downloaded: true };
  }

  async openNative() {
    return { ok: true };
  }

  track(event, props = {}) {
    console.debug(`[battle] ${event}`, props);
  }
}

function downloadDataUrl(dataUrl, filename) {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

/**
 * 鸿蒙 javaScriptProxy 的扁平桥：方法直接返回 JSON 字符串。
 * 不依赖 window.BattleBridge.battle.get 这种嵌套对象（Proxy 只暴露顶层方法）。
 */
class FlatNativeBridge {
  constructor(native) {
    this.native = native;
    this.isNative = true;
    this.mode = 'native-flat';
  }

  async ready() {
    return { platform: 'harmony', containerVersion: '2.5.0' };
  }

  async getBattle(territoryId) {
    const raw = this.native.getBattle(territoryId || '');
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!value) {
      throw new BridgeError('BATTLE_EMPTY', '战报数据为空');
    }
    return value;
  }

  async getMap(territoryId) {
    const raw = await this.native.getMap(territoryId || '');
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  }

  async export(options) {
    // Web 容器截不到自己的像素：原生 capturePage 只返回空串。
    // 有卡面节点时先在页面里用 canvas 生成，原生只兜底没有节点的情况。
    if (options?.node) {
      const dataUrl = await nodeToPng(options.node, {
        cssWidth: options.cssWidth,
        cssHeight: options.cssHeight,
        exportWidth: options.width,
        exportHeight: options.height,
        scale: options.scale ?? 3,
        background: options.background ?? '#070a08'
      });
      if (!dataUrl) {
        throw new BridgeError('EXPORT_EMPTY', '导出结果为空');
      }
      return { dataUrl };
    }
    if (typeof this.native.capturePage === 'function') {
      return { dataUrl: await this.native.capturePage() };
    }
    throw new BridgeError('EXPORT_EMPTY', '导出节点为空');
  }
  async saveImage(dataUrl) {
    const result = await this.native.saveImage(dataUrl);
    return { ok: true, uri: result };
  }

  async shareImage(dataUrl, text) {
    const result = await this.native.shareImage(dataUrl, text);
    return { ok: true, result };
  }

  async openNative(route) {
    if (route === 'back' && typeof this.native.back === 'function') {
      this.native.back();
    }
    return { ok: true };
  }

  track(event, props = {}) {
    try {
      this.native.track?.(event, JSON.stringify(props));
    } catch {
      // 埋点失败不阻断主流程
    }
  }
}

export function createBridge() {
  // 设计预览/自动化：强制 mock，避免被工作台注入的容器 Bridge 干扰。
  if (new URLSearchParams(location.search).has('mock')) {
    return new BrowserBridge({ mock: true });
  }
  if (typeof window.BattleBridge?.getBattle === 'function') {
    return new FlatNativeBridge(window.BattleBridge);
  }
  if (window.BattleBridge?.battle?.get) {
    return new NativeBridge(window.BattleBridge);
  }
  if (typeof window.H5Pro?.invoke === 'function') {
    return new H5ProBridge(window.H5Pro);
  }
  return new BrowserBridge({ mock: true });
}
