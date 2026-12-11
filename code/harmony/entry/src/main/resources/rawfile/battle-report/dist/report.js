(() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __esm = (fn, res) => function __init() {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // src/mock-battle.js
  var mock_battle_exports = {};
  __export(mock_battle_exports, {
    getMockBattle: () => getMockBattle
  });
  function daysAgo(days) {
    return new Date(Date.now() - days * 864e5).toISOString();
  }
  function getMockBattle(territoryId2 = "T-0042-7A") {
    return {
      id: territoryId2,
      name: "徐汇滨江",
      emblem: "图",
      sport: "run",
      owner: {
        nickname: "林",
        shortCode: "7A2F"
      },
      areaM2: 42e4,
      revision: 12,
      acquiredAt: daysAgo(37),
      geometry: {
        type: "Polygon",
        coordinates: [[
          [121.452, 31.1812],
          [121.4548, 31.1796],
          [121.4586, 31.18],
          [121.4608, 31.1826],
          [121.4596, 31.1858],
          [121.4562, 31.1872],
          [121.4528, 31.1862],
          [121.4512, 31.1836],
          [121.452, 31.1812]
        ]]
      },
      map: null
    };
  }
  var init_mock_battle = __esm({
    "src/mock-battle.js"() {
    }
  });

  // src/bridge.js
  init_mock_battle();

  // src/capture.js
  var STYLE_LINK_SELECTOR = 'link[rel="stylesheet"]';
  async function waitForExportReady(root) {
    var _a, _b;
    if ((_a = document.fonts) == null ? void 0 : _a.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1200))
      ]);
    }
    const images = [...(_b = root == null ? void 0 : root.querySelectorAll("img")) != null ? _b : []];
    const waitImages = Promise.all(images.map((image) => {
      if (image.complete) {
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", resolve, { once: true });
      });
    }));
    await Promise.race([
      waitImages,
      new Promise((resolve) => setTimeout(resolve, 1200))
    ]);
  }
  async function loadStyleText() {
    const links = [...document.querySelectorAll(STYLE_LINK_SELECTOR)];
    const texts = await Promise.all(links.map(async (link) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3e3);
      try {
        const response = await fetch(link.href, { signal: controller.signal });
        return response.ok ? await response.text() : "";
      } catch {
        return "";
      } finally {
        clearTimeout(timer);
      }
    }));
    return texts.join("\n").replace(/:root/g, ".b-export-root").replace(/@import[^;]+;/g, "");
  }
  function createSvg(node, {
    css,
    cssWidth,
    cssHeight,
    exportWidth,
    exportHeight,
    background
  }) {
    const clone = node.cloneNode(true);
    clone.removeAttribute("id");
    clone.style.width = `${cssWidth}px`;
    clone.style.height = `${cssHeight}px`;
    clone.style.maxWidth = "none";
    clone.style.margin = "0";
    clone.style.transform = "none";
    clone.style.animation = "none";
    clone.style.transition = "none";
    const wrapper = document.createElement("div");
    wrapper.className = "b-export-root";
    wrapper.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    wrapper.style.width = `${cssWidth}px`;
    wrapper.style.height = `${cssHeight}px`;
    wrapper.style.overflow = "hidden";
    wrapper.style.background = background;
    const style = document.createElement("style");
    style.textContent = `${css}
    .b-export-root, .b-export-root * { animation: none !important; transition: none !important; }
    .b-export-root { box-sizing: border-box; }
    .b-export-root .b-card, .b-export-root .b-story { box-shadow: none !important; }
  `;
    wrapper.append(style, clone);
    const serialized = new XMLSerializer().serializeToString(wrapper);
    return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${exportWidth}" height="${exportHeight}" viewBox="0 0 ${cssWidth} ${cssHeight}">
      <rect width="${cssWidth}" height="${cssHeight}" fill="${background}"/>
      <foreignObject x="0" y="0" width="${cssWidth}" height="${cssHeight}">
        ${serialized}
      </foreignObject>
    </svg>
  `;
  }
  async function solidCardPng({
    width = 1080,
    height = 1440,
    background = "#070a08",
    accent = "#c8ff4d",
    lines = []
  } = {}) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw Object.assign(new Error("纯色卡面不可用"), { code: "FALLBACK_CANVAS_UNAVAILABLE" });
    }
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "rgba(200, 255, 77, 0.10)";
    context.lineWidth = 2;
    const step = Math.round(width / 12);
    for (let x = step; x < width; x += step) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    for (let y = step; y < height; y += step) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    const pad = Math.round(width * 0.06);
    context.strokeStyle = accent;
    context.lineWidth = Math.max(2, Math.round(width * 4e-3));
    context.strokeRect(pad, pad, width - pad * 2, height - pad * 2);
    context.fillStyle = accent;
    context.textBaseline = "top";
    const [title = "圈地运动 · 战报", ...rest] = lines;
    context.font = `700 ${Math.round(width * 0.075)}px sans-serif`;
    context.fillText(String(title).slice(0, 16), pad * 2, pad * 2);
    context.font = `400 ${Math.round(width * 0.036)}px sans-serif`;
    rest.slice(0, 4).forEach((line, index) => {
      context.fillText(String(line).slice(0, 32), pad * 2, pad * 2 + Math.round(width * 0.11) * (index + 1));
    });
    context.font = `400 ${Math.round(width * 0.028)}px sans-serif`;
    context.fillText("纯色降级卡面 · 底图不可用", pad * 2, height - pad * 2 - Math.round(width * 0.03));
    return canvas.toDataURL("image/png");
  }
  async function nodeToPng(node, {
    cssWidth,
    cssHeight,
    exportWidth,
    exportHeight,
    scale = 3,
    background = "#070a08"
  }) {
    if (!node) {
      throw new Error("CAPTURE_NODE_MISSING");
    }
    await waitForExportReady(node);
    const css = await loadStyleText();
    const svg = createSvg(node, {
      css,
      cssWidth,
      cssHeight,
      exportWidth,
      exportHeight,
      background
    });
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.decoding = "async";
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("CAPTURE_SVG_TIMEOUT")), 4e3);
        image.onload = () => {
          clearTimeout(timer);
          resolve();
        };
        image.onerror = () => {
          clearTimeout(timer);
          reject(new Error("CAPTURE_SVG_LOAD_FAILED"));
        };
        image.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = exportWidth;
      canvas.height = exportHeight;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("CAPTURE_CANVAS_UNAVAILABLE");
      }
      context.fillStyle = background;
      context.fillRect(0, 0, exportWidth, exportHeight);
      context.drawImage(image, 0, 0, exportWidth, exportHeight);
      return canvas.toDataURL("image/png");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // src/bridge.js
  var BridgeError = class extends Error {
    constructor(code, message, cause) {
      super(message || code);
      this.name = "BridgeError";
      this.code = code;
      this.cause = cause;
    }
  };
  function withTimeout(promise, timeoutMs, code) {
    if (!timeoutMs || timeoutMs <= 0) {
      return promise;
    }
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        setTimeout(() => reject(new BridgeError(code, "Bridge timeout")), timeoutMs);
      })
    ]);
  }
  function callMethod(target, method, params2, timeoutMs) {
    const fn = method.split(".").reduce((object, key) => object == null ? void 0 : object[key], target);
    if (typeof fn !== "function") {
      return Promise.reject(new BridgeError("BRIDGE_METHOD_MISSING", `Missing ${method}`));
    }
    try {
      return withTimeout(Promise.resolve(fn.call(target, params2)), timeoutMs, "BRIDGE_TIMEOUT");
    } catch (error) {
      return Promise.reject(new BridgeError("BRIDGE_CALL_FAILED", error == null ? void 0 : error.message, error));
    }
  }
  var NativeBridge = class {
    constructor(native) {
      this.native = native;
      this.isNative = true;
      this.mode = "native";
    }
    async ready() {
      if (typeof this.native.ready === "function") {
        return this.native.ready();
      }
      return { platform: "native", containerVersion: "3.0.0" };
    }
    async getBattle(territoryId2) {
      const result = await callMethod(this.native, "battle.get", { territoryId: territoryId2 }, 8e3);
      if (!result) {
        throw new BridgeError("BATTLE_EMPTY", "战报数据为空");
      }
      return result;
    }
    async getMap(territoryId2) {
      try {
        return await callMethod(this.native, "battle.map", { territoryId: territoryId2 }, 8e3);
      } catch (error) {
        if (error.code === "BRIDGE_METHOD_MISSING") {
          return null;
        }
        throw error;
      }
    }
    async export(options) {
      const result = await callMethod(this.native, "capture.export", options, 12e3);
      if (!(result == null ? void 0 : result.dataUrl)) {
        throw new BridgeError("EXPORT_EMPTY", "导出结果为空");
      }
      return result;
    }
    async saveImage(dataUrl) {
      return callMethod(this.native, "save.image", { dataUrl }, 8e3);
    }
    async shareImage(dataUrl, text) {
      return callMethod(this.native, "share.image", { dataUrl, text }, 1e4);
    }
    async openNative(route) {
      return callMethod(this.native, "openNative", { route }, 5e3);
    }
    track(event, props = {}) {
      var _a, _b;
      try {
        (_b = (_a = this.native).track) == null ? void 0 : _b.call(_a, event, props);
      } catch {
      }
    }
  };
  var H5ProBridge = class extends NativeBridge {
    constructor(h5pro) {
      super({
        ready: () => {
          var _a;
          return (_a = h5pro.invoke) == null ? void 0 : _a.call(h5pro, "ready", {});
        },
        battle: {
          get: ({ territoryId: territoryId2 }) => h5pro.invoke("battle.get", { territoryId: territoryId2 }),
          map: ({ territoryId: territoryId2 }) => h5pro.invoke("battle.map", { territoryId: territoryId2 })
        },
        capture: {
          export: (options) => h5pro.invoke("capture.export", options)
        },
        save: {
          image: ({ dataUrl }) => h5pro.invoke("save.image", { dataUrl })
        },
        share: {
          image: ({ dataUrl, text }) => h5pro.invoke("share.image", { dataUrl, text })
        },
        openNative: ({ route }) => h5pro.invoke("openNative", { route }),
        track: (event, props) => h5pro.invoke("track", { event, props })
      });
      this.mode = "h5pro";
    }
  };
  var BrowserBridge = class {
    constructor({ mock = true } = {}) {
      var _a;
      this.isNative = false;
      this.mock = mock;
      this.mode = mock ? "mock" : "browser";
      this.token = (_a = window.__BATTLE_TOKEN__) != null ? _a : null;
    }
    async ready() {
      return {
        platform: "browser",
        containerVersion: "preview",
        safeArea: { top: 0, bottom: 0 },
        theme: "dark"
      };
    }
    async getBattle(territoryId2) {
      if (this.mock) {
        return getMockBattle(territoryId2 || "T-0042-7A");
      }
      const response = await fetch(`/v1/territories/${encodeURIComponent(territoryId2)}`, {
        headers: this.token ? { Authorization: `Bearer ${this.token}` } : {}
      });
      if (!response.ok) {
        throw new BridgeError(
          response.status === 404 ? "BATTLE_NOT_FOUND" : "BATTLE_LOAD_FAILED",
          `战报加载失败：${response.status}`
        );
      }
      return response.json();
    }
    async getMap() {
      return null;
    }
    async export(options) {
      if (!(options == null ? void 0 : options.node)) {
        throw new BridgeError("EXPORT_NODE_MISSING", "浏览器导出缺少卡面节点");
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
      return { saved: true, mode: "download" };
    }
    async shareImage(dataUrl, text) {
      var _a;
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], `battle-${Date.now()}.png`, { type: "image/png" });
      if ((_a = navigator.canShare) == null ? void 0 : _a.call(navigator, { files: [file] })) {
        await navigator.share({ files: [file], text, title: "圈地运动 · 战报" });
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
  };
  function downloadDataUrl(dataUrl, filename) {
    const anchor = document.createElement("a");
    anchor.href = dataUrl;
    anchor.download = filename;
    anchor.rel = "noopener";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  }
  var FlatNativeBridge = class {
    constructor(native) {
      this.native = native;
      this.isNative = true;
      this.mode = "native-flat";
    }
    async ready() {
      return { platform: "harmony", containerVersion: "2.5.0" };
    }
    async getBattle(territoryId2) {
      const raw = this.native.getBattle(territoryId2 || "");
      const value = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!value) {
        throw new BridgeError("BATTLE_EMPTY", "战报数据为空");
      }
      return value;
    }
    async getMap(territoryId2) {
      const raw = await this.native.getMap(territoryId2 || "");
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    }
    async export(options) {
      const native = this.native || {};
      if (typeof native.capturePage === "function") {
        if (options == null ? void 0 : options.rect) {
          try {
            return { dataUrl: await native.capturePage(JSON.stringify(options.rect)), mode: "native-capture" };
          } catch (error) {
            this.lastCaptureError = error;
          }
        }
        return { dataUrl: await native.capturePage(), mode: "native-capture" };
      }
      const dataUrl = await solidCardPng({
        width: options == null ? void 0 : options.width,
        height: options == null ? void 0 : options.height,
        background: options == null ? void 0 : options.background,
        lines: options == null ? void 0 : options.fallbackLines
      });
      return { dataUrl, mode: "fallback-solid" };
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
      if (route === "back" && typeof this.native.back === "function") {
        this.native.back();
      }
      return { ok: true };
    }
    track(event, props = {}) {
      var _a, _b;
      try {
        (_b = (_a = this.native).track) == null ? void 0 : _b.call(_a, event, JSON.stringify(props));
      } catch {
      }
    }
  };
  function createBridge() {
    var _a, _b, _c, _d;
    if (new URLSearchParams(location.search).has("mock")) {
      return new BrowserBridge({ mock: true });
    }
    if (typeof ((_a = window.BattleBridge) == null ? void 0 : _a.getBattle) === "function") {
      return new FlatNativeBridge(window.BattleBridge);
    }
    if ((_c = (_b = window.BattleBridge) == null ? void 0 : _b.battle) == null ? void 0 : _c.get) {
      return new NativeBridge(window.BattleBridge);
    }
    if (typeof ((_d = window.H5Pro) == null ? void 0 : _d.invoke) === "function") {
      return new H5ProBridge(window.H5Pro);
    }
    return new BrowserBridge({ mock: true });
  }

  // src/export-flow.js
  var FORMATS = {
    "3:4": {
      cssWidth: 360,
      cssHeight: 480,
      width: 1080,
      height: 1440,
      label: "3:4"
    },
    "9:16": {
      cssWidth: 360,
      cssHeight: 640,
      width: 1080,
      height: 1920,
      label: "9:16"
    },
    "1:1": {
      cssWidth: 360,
      cssHeight: 360,
      width: 1080,
      height: 1080,
      label: "1:1"
    }
  };
  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  async function exportBattle({
    bridge: bridge2,
    node,
    selector,
    format = "3:4",
    scale = 3,
    background = "#070a08",
    fallbackLines = []
  }) {
    const spec = FORMATS[format];
    if (!spec) {
      throw Object.assign(new Error(`不支持导出比例：${format}`), { code: "EXPORT_FORMAT_UNSUPPORTED" });
    }
    if (!node) {
      throw Object.assign(new Error("缺少卡面节点"), { code: "EXPORT_NODE_MISSING" });
    }
    try {
      node.scrollIntoView({ block: "start" });
    } catch {
    }
    await delay(80);
    const rect = node.getBoundingClientRect();
    const options = {
      selector,
      rect: {
        x: Math.round(rect.x),
        y: Math.round(rect.y + window.scrollY),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      format,
      width: spec.width,
      height: spec.height,
      cssWidth: spec.cssWidth,
      cssHeight: spec.cssHeight,
      scale,
      background
    };
    options.fallbackLines = fallbackLines;
    options.node = node;
    node.classList.add("is-exporting");
    let lastError;
    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await waitForExportReady(node);
          await delay(32);
          const result = await bridge2.export(options);
          if (!(result == null ? void 0 : result.dataUrl)) {
            throw Object.assign(new Error("导出结果为空"), { code: "EXPORT_EMPTY" });
          }
          return result;
        } catch (error) {
          lastError = error;
          if (attempt < 2) {
            await delay(160 * (attempt + 1));
          }
        }
      }
      throw lastError;
    } finally {
      node.classList.remove("is-exporting");
    }
  }

  // src/battle-model.js
  var EARTH_RADIUS_M = 63710088e-1;
  function hashSerial(territoryId2) {
    let hash = 2166136261;
    const text = String(territoryId2 != null ? territoryId2 : "");
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) % 997 + 1;
  }
  function padSerial(serial) {
    return String(serial).padStart(3, "0");
  }
  function deriveSerial(territoryId2) {
    const text = String(territoryId2 != null ? territoryId2 : "");
    const match = text.match(/-(\d{2,4})(?:-|$)/);
    if (match) {
      const value = Number(match[1]) % 997;
      return value || 1;
    }
    return hashSerial(text);
  }
  function pickOuterRing(source) {
    if (!source) {
      return [];
    }
    if (Array.isArray(source)) {
      return removeDuplicateTail(source.filter((point) => Array.isArray(point) && point.length >= 2).map((point) => [Number(point[0]), Number(point[1])]).filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat)));
    }
    if (source.type === "Polygon" && Array.isArray(source.coordinates)) {
      return pickOuterRing(source.coordinates[0]);
    }
    if (source.type === "MultiPolygon" && Array.isArray(source.coordinates)) {
      let best = [];
      let bestArea = -1;
      for (const polygon of source.coordinates) {
        const ring = pickOuterRing(polygon == null ? void 0 : polygon[0]);
        if (ring.length < 3) {
          continue;
        }
        const area = Math.abs(ringArea(ring));
        if (area > bestArea) {
          best = ring;
          bestArea = area;
        }
      }
      return best;
    }
    return [];
  }
  function ringArea(ring) {
    let sum = 0;
    for (let index = 0; index < ring.length; index += 1) {
      const [x1, y1] = ring[index];
      const [x2, y2] = ring[(index + 1) % ring.length];
      sum += x1 * y2 - x2 * y1;
    }
    return sum / 2;
  }
  function computePerimeterM(ring) {
    if (!Array.isArray(ring) || ring.length < 3) {
      return null;
    }
    let total = 0;
    for (let index = 0; index < ring.length; index += 1) {
      const [lng1, lat1] = ring[index];
      const [lng2, lat2] = ring[(index + 1) % ring.length];
      total += haversine(lng1, lat1, lng2, lat2);
    }
    return total;
  }
  function haversine(lng1, lat1, lng2, lat2) {
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLng = (lng2 - lng1) * toRad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  function formatAreaKm2(areaM2) {
    return (Number(areaM2 || 0) / 1e6).toFixed(2);
  }
  function formatAreaExact(areaM2) {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
      Math.round(Number(areaM2 || 0))
    );
  }
  function formatPerimeter(perimeterM) {
    if (!Number.isFinite(perimeterM) || perimeterM <= 0) {
      return "—";
    }
    return perimeterM >= 1e3 ? `${(perimeterM / 1e3).toFixed(1)} km` : `${Math.round(perimeterM)} m`;
  }
  function formatHeldDays(acquiredAt, now = /* @__PURE__ */ new Date()) {
    const acquired = Date.parse(acquiredAt);
    if (!Number.isFinite(acquired)) {
      return 0;
    }
    return Math.max(0, Math.floor((now.getTime() - acquired) / 864e5));
  }
  function formatDate(acquiredAt) {
    const date = new Date(acquiredAt);
    if (Number.isNaN(date.getTime())) {
      return "—";
    }
    return `${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
  }
  function formatSport(sport, style = "signal") {
    var _a;
    const map = {
      run: style === "blueprint" ? "RUN / 界址已确认" : "RUN / SEALED",
      ride: style === "blueprint" ? "RIDE / 界址已确认" : "RIDE / SEALED",
      walk: style === "blueprint" ? "WALK / 界址已确认" : "WALK / SEALED"
    };
    return (_a = map[sport]) != null ? _a : map.run;
  }
  function sportName(sport) {
    var _a;
    return (_a = { run: "跑步", ride: "骑行", walk: "步行" }[sport]) != null ? _a : "运动";
  }
  function approximateCoordinate(ring) {
    if (!Array.isArray(ring) || ring.length === 0) {
      return "—";
    }
    const sum = ring.reduce(
      (acc, [lng2, lat2]) => ({ lng: acc.lng + lng2, lat: acc.lat + lat2 }),
      { lng: 0, lat: 0 }
    );
    const lat = sum.lat / ring.length;
    const lng = sum.lng / ring.length;
    return `${lat.toFixed(1)}° N / ${lng.toFixed(1)}° E`;
  }
  function normalizePoint(point) {
    var _a;
    if (Array.isArray(point) && point.length >= 2) {
      return [Number(point[0]), Number(point[1])];
    }
    if (point && typeof point === "object") {
      return [Number((_a = point.lng) != null ? _a : point.lon), Number(point.lat)];
    }
    return null;
  }
  function normalizeRing(ring) {
    if (!Array.isArray(ring)) {
      return [];
    }
    const points = ring.map(normalizePoint).filter(Boolean);
    return removeDuplicateTail(points);
  }
  function removeDuplicateTail(points) {
    if (points.length > 1) {
      const first = points[0];
      const last = points[points.length - 1];
      if (first[0] === last[0] && first[1] === last[1]) {
        points.pop();
      }
    }
    return points;
  }
  function ringToSvg(ring, width = 320, height = 142, pad = 10) {
    const points = normalizeRing(ring);
    if (points.length < 3) {
      return { d: "", points: [], dots: [], center: null };
    }
    const lngs = points.map(([lng]) => lng);
    const lats = points.map(([, lat]) => lat);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const dx = Math.max(maxLng - minLng, 1e-9);
    const dy = Math.max(maxLat - minLat, 1e-9);
    const scale = Math.min((width - pad * 2) / dx, (height - pad * 2) / dy);
    const drawW = dx * scale;
    const drawH = dy * scale;
    const ox = (width - drawW) / 2;
    const oy = (height - drawH) / 2;
    const projected = points.map(([lng, lat]) => [
      ox + (lng - minLng) * scale,
      height - (oy + (lat - minLat) * scale)
    ]);
    const d = projected.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ") + " Z";
    const center = projected.reduce(
      (acc, [x, y]) => ({ x: acc.x + x / projected.length, y: acc.y + y / projected.length }),
      { x: 0, y: 0 }
    );
    const dotIndexes = [.../* @__PURE__ */ new Set([
      0,
      Math.floor(projected.length / 3),
      Math.floor(projected.length * 2 / 3)
    ])];
    const dots = dotIndexes.map((index) => projected[index]);
    return { d, points: projected, dots, center };
  }
  function normalizeBattle(raw, now = /* @__PURE__ */ new Date()) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n;
    const territory = (_b = (_a = raw == null ? void 0 : raw.territory) != null ? _a : raw) != null ? _b : {};
    const ring = normalizeRing(
      (_d = (_c = territory.ring) != null ? _c : territory.outerRing) != null ? _d : pickOuterRing(territory.geometry)
    );
    const id = String((_f = (_e = territory.id) != null ? _e : territory.territoryId) != null ? _f : "unknown");
    const owner = (_g = territory.owner) != null ? _g : {};
    const sport = ["run", "ride", "walk"].includes(territory.sport) ? territory.sport : "run";
    const areaM2 = Number((_h = territory.areaM2) != null ? _h : 0);
    const acquiredAt = (_i = territory.acquiredAt) != null ? _i : (/* @__PURE__ */ new Date()).toISOString();
    const serial = padSerial(deriveSerial(id));
    const shortCode = String((_j = owner.shortCode) != null ? _j : "").trim();
    const code = `T-${serial.padStart(4, "0")}-${shortCode.slice(0, 2).toUpperCase() || "NG"}`;
    return {
      id,
      name: String(territory.name || "未命名领地"),
      emblem: String(territory.emblem || "图"),
      sport,
      sportName: sportName(sport),
      owner: {
        nickname: String(owner.nickname || "匿名跑者"),
        shortCode
      },
      areaM2,
      areaKm2: formatAreaKm2(areaM2),
      areaExact: formatAreaExact(areaM2),
      acquiredAt,
      revision: Number((_k = territory.revision) != null ? _k : 1),
      heldDays: formatHeldDays(acquiredAt, now),
      dateText: formatDate(acquiredAt),
      ring,
      perimeterM: computePerimeterM(ring),
      perimeterText: formatPerimeter(computePerimeterM(ring)),
      coordinateText: approximateCoordinate(ring),
      serial,
      code,
      ghost: serial.slice(-2),
      hasRing: ring.length >= 3,
      hasMapImage: Boolean((_l = territory.map) == null ? void 0 : _l.imageUrl),
      mapImageUrl: (_n = (_m = territory.map) == null ? void 0 : _m.imageUrl) != null ? _n : null
    };
  }

  // src/battle-map.js
  var MAP_VIEW = Object.freeze({ width: 320, height: 142 });
  var EPSILON = 1e-6;
  function finiteNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  function normalizeMapFrame(map) {
    var _a, _b;
    const points = [];
    if (Array.isArray(map == null ? void 0 : map.points)) {
      for (const point of map.points) {
        if (!Array.isArray(point) || point.length < 2) {
          continue;
        }
        const u = finiteNumber(point[0]);
        const v = finiteNumber(point[1]);
        if (u !== null && v !== null) {
          points.push([u, v]);
        }
      }
    }
    const width = (_a = finiteNumber(map == null ? void 0 : map.width)) != null ? _a : 0;
    const height = (_b = finiteNumber(map == null ? void 0 : map.height)) != null ? _b : 0;
    return {
      points: points.length >= 3 ? points : [],
      width: width > 0 ? width : 0,
      height: height > 0 ? height : 0
    };
  }
  function bounds(points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(maxX - minX, EPSILON),
      height: Math.max(maxY - minY, EPSILON),
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2
    };
  }
  function coverBox(width, height, frame, centerX, centerY) {
    if (frame.width > 0 && frame.height > 0) {
      const ratio = frame.height / frame.width;
      const imageWidth = Math.max(width, height / ratio);
      const imageHeight = imageWidth * ratio;
      return { x: centerX - imageWidth / 2, y: centerY - imageHeight / 2, width: imageWidth, height: imageHeight };
    }
    return { x: centerX - width / 2, y: centerY - height / 2, width, height };
  }
  function polygonArea(points) {
    if (!Array.isArray(points) || points.length < 3) {
      return 0;
    }
    let sum = 0;
    for (let index = 0; index < points.length; index += 1) {
      const [x1, y1] = points[index];
      const [x2, y2] = points[(index + 1) % points.length];
      sum += x1 * y2 - x2 * y1;
    }
    return Math.abs(sum) / 2;
  }
  function isRingUsable(points, minArea = 1e-6) {
    return Array.isArray(points) && points.length >= 3 && polygonArea(points) > minArea;
  }
  function isMapPhotoUsable(url, points) {
    const href = typeof url === "string" ? url.trim() : "";
    return href.length > 0 && isRingUsable(points);
  }
  var MAP_PHASE = Object.freeze({
    idle: "idle",
    loading: "loading",
    ready: "ready",
    failed: "failed"
  });
  var MAP_TIMEOUT_MS = 8e3;
  var MAP_LOADING_GRACE_MS = 300;
  var MAP_HINT = Object.freeze({
    loading: "正在读取底图…",
    failed: "这块地暂时取不到底图",
    noRing: "这块地没有轮廓，画不了圈内地图"
  });
  function resolveMapUi({ phase, url, points, showMap }) {
    const usable = isMapPhotoUsable(url, points);
    if (phase === MAP_PHASE.idle) {
      return { disabled: true, checked: false, showImage: false, showLoading: false, hint: "", retryable: false };
    }
    if (phase === MAP_PHASE.loading) {
      return { disabled: true, checked: false, showImage: false, showLoading: true, hint: MAP_HINT.loading, retryable: false };
    }
    if (phase === MAP_PHASE.failed) {
      return { disabled: true, checked: false, showImage: false, showLoading: false, hint: MAP_HINT.failed, retryable: isRingUsable(points) };
    }
    if (!usable) {
      return {
        disabled: true,
        checked: false,
        showImage: false,
        showLoading: false,
        hint: isRingUsable(points) ? MAP_HINT.failed : MAP_HINT.noRing,
        retryable: false
      };
    }
    const show = Boolean(showMap);
    return { disabled: false, checked: show, showImage: show, showLoading: false, hint: "", retryable: false };
  }
  function placeMapImage(frame, ringPoints, view = MAP_VIEW, cover = 1) {
    const safeFrame = normalizeMapFrame(frame);
    const ring = Array.isArray(ringPoints) && ringPoints.length >= 3 ? bounds(ringPoints) : { minX: 0, minY: 0, maxX: view.width, maxY: view.height, width: view.width, height: view.height, centerX: view.width / 2, centerY: view.height / 2 };
    if (safeFrame.points.length < 3) {
      return coverBox(view.width, view.height, safeFrame, view.width / 2, view.height / 2);
    }
    const shot = bounds(safeFrame.points);
    const perUnitX = ring.width / shot.width;
    const perUnitY = ring.height / shot.height;
    let imageWidth;
    let imageHeight;
    if (safeFrame.width > 0 && safeFrame.height > 0) {
      const ratio = safeFrame.height / safeFrame.width;
      imageWidth = Math.max(perUnitX, perUnitY / ratio) * cover;
      imageHeight = imageWidth * ratio;
    } else {
      imageWidth = perUnitX * cover;
      imageHeight = perUnitY * cover;
    }
    return {
      x: ring.centerX - shot.centerX * imageWidth,
      y: ring.centerY - shot.centerY * imageHeight,
      width: imageWidth,
      height: imageHeight
    };
  }

  // src/ui.js
  function byId(id, root = document) {
    var _a, _b;
    const node = (_b = (_a = root.getElementById) == null ? void 0 : _a.call(root, id)) != null ? _b : root.querySelector(`#${id}`);
    if (!node) {
      throw new Error(`UI_NODE_MISSING: #${id}`);
    }
    return node;
  }
  function setText(node, value) {
    if (node) {
      node.textContent = value != null ? value : "";
    }
  }
  function setHidden(node, hidden) {
    if (node) {
      node.hidden = Boolean(hidden);
    }
  }
  var toastTimer = 0;
  function toast(message, { tone = "info", duration = 2600 } = {}) {
    const node = document.getElementById("toast");
    if (!node) {
      return;
    }
    clearTimeout(toastTimer);
    node.textContent = message;
    node.dataset.tone = tone;
    node.classList.add("is-open");
    toastTimer = window.setTimeout(() => {
      node.classList.remove("is-open");
    }, duration);
  }
  function setButtonBusy(button, busy, busyLabel = "处理中…") {
    if (!button) {
      return;
    }
    if (busy) {
      button.dataset.idleLabel = button.textContent;
      button.textContent = busyLabel;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
    } else {
      if (button.dataset.idleLabel) {
        button.textContent = button.dataset.idleLabel;
        delete button.dataset.idleLabel;
      }
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }
  function formatClock(date = /* @__PURE__ */ new Date()) {
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  function isPreviewMode() {
    return location.protocol === "file:" || new URLSearchParams(location.search).has("mock");
  }

  // src/report.js
  var bridge = createBridge();
  var params = new URLSearchParams(location.search);
  var territoryId = params.get("id") || params.get("territoryId") || void 0;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var XLINK_NS = "http://www.w3.org/1999/xlink";
  var MAP_PAD = 18;
  var card = byId("battleCard");
  var mapNode = byId("bMap");
  var mapImage = byId("bMapImg");
  var mapShade = byId("bMapShade");
  var mapClipPath = byId("terrClipPath");
  var mapSwitch = byId("mapSwitch");
  var mapHint = byId("mapHint");
  var mapLoading = byId("bMapLoading");
  var mapRetryBtn = byId("mapRetryBtn");
  var nameSwitch = byId("nameSwitch");
  var saveBtn = byId("saveBtn");
  var shareLink = byId("shareLink");
  var state = {
    battle: null,
    style: params.get("style") === "blueprint" ? "blueprint" : "signal",
    showMap: true,
    showName: true,
    mapImageUrl: null,
    mapFrame: normalizeMapFrame(null),
    // idle → loading → ready / failed：开关与加载态都按这个阶段渲染，避免首帧就点亮。
    mapPhase: MAP_PHASE.idle,
    mapRetryUsed: false
  };
  var bridgeProbed = false;
  function probeBridge(tag) {
    if (bridgeProbed) {
      return;
    }
    bridgeProbed = true;
    const native = window.BattleBridge || {};
    const probe = {
      tag,
      hasBridge: Boolean(window.BattleBridge),
      keys: Object.keys(native),
      typeofCapture: typeof native.capturePage,
      typeofSave: typeof native.saveImage,
      typeofShare: typeof native.shareImage,
      typeofGetMap: typeof native.getMap,
      typeofTrack: typeof native.track,
      bridgeMode: bridge.mode,
      isNative: Boolean(bridge.isNative),
      href: String(location.href).slice(0, 160)
    };
    console.info("[battle] battle_bridge_probe " + JSON.stringify(probe));
    bridge.track("battle_bridge_probe", probe);
  }
  function errorInfo(step, error) {
    var _a, _b, _c, _d, _e;
    return {
      step,
      code: String((_a = error == null ? void 0 : error.code) != null ? _a : ""),
      name: String((_b = error == null ? void 0 : error.name) != null ? _b : ""),
      message: String((_d = (_c = error == null ? void 0 : error.message) != null ? _c : error) != null ? _d : ""),
      stack: String((_e = error == null ? void 0 : error.stack) != null ? _e : "").split("\n").slice(0, 2).join(" | ")
    };
  }
  function reportSaveError(step, error) {
    const info = errorInfo(step, error);
    console.error("[battle] battle_save_error " + JSON.stringify(info));
    bridge.track("battle_save_error", info);
  }
  function setStyle(style) {
    state.style = style;
    card.classList.toggle("b-card--blueprint", style === "blueprint");
    for (const chip of document.querySelectorAll("[data-style]")) {
      const active = chip.dataset.style === style;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", String(active));
    }
    setHidden(byId("blueprintStrip"), style !== "blueprint");
    if (state.battle) {
      renderStyleCopy();
      renderSerial();
    }
  }
  function renderStyleCopy() {
    const battle = state.battle;
    const isBlueprint = state.style === "blueprint";
    byId("metaKicker").textContent = isBlueprint ? "SURVEY / BLUEPRINT" : "SIGNAL / FIELD REPORT";
    byId("pageTitle").innerHTML = isBlueprint ? "把一块地，<br>画成一张图。" : "这一块，<br>归你了。";
    byId("pageLede").textContent = isBlueprint ? "同一份结算数据，换成测绘的语言：界址、面积、周长。数字不变，看法变了。" : `这次${battle.sportName}，在${battle.name}收口。数字来自结算记录，不是估算。`;
    setText(byId("bSport"), formatSport(battle.sport, state.style));
    setText(byId("bBrand"), isBlueprint ? "SURVEY DIVISION" : "TERRITORY DIVISION");
    setText(byId("bLockText"), isBlueprint ? "界址已确认" : "TERRITORY LOCKED");
    document.querySelector(".b-tagline").textContent = isBlueprint ? "量算：球面近似 · 取整到米。" : "每一块地，都有出处。";
    setText(byId("bFooterLeft"), isBlueprint ? "制图局 / SURVEY DIVISION" : "制图局 / TERRITORY DIVISION");
    setText(byId("bAreaSub"), isBlueprint ? `${battle.areaExact} m² · 图幅 1:2 000` : `${battle.areaExact} m² · AREA SECURED`);
    setText(byId("bSerialSub"), isBlueprint ? `图幅 ${battle.ghost} · 已落印` : `FIELD REPORT · ${battle.serial}`);
    setText(byId("bFooterRight"), `NO. ${battle.code.replace(/^T-/, "")}`);
    byId("bpFig").textContent = "1:2 000";
    byId("bpDatum").textContent = "WGS84";
    byId("bpPoints").textContent = String(battle.ring.length);
  }
  function renderSerial() {
    if (!state.battle) {
      return;
    }
    const { battle } = state;
    setText(byId("bSerial"), battle.code);
    setText(byId("bGhost"), battle.ghost);
    setText(byId("bSerialSub"), state.style === "blueprint" ? `图幅 ${battle.ghost} · 已落印` : `FIELD REPORT · ${battle.serial}`);
  }
  function renderOwner() {
    if (!state.battle) {
      return;
    }
    const { battle } = state;
    const date = formatDate(battle.acquiredAt);
    const owner = state.showName ? `${battle.owner.nickname} · ${battle.owner.shortCode || "—"} · ${date} 落印` : `匿名跑者 · ${date} 落印`;
    setText(byId("bOwner"), owner);
    nameSwitch.setAttribute("aria-checked", String(state.showName));
    nameSwitch.classList.toggle("is-on", state.showName);
  }
  function renderMap() {
    if (!state.battle) {
      return;
    }
    const path = byId("territoryPath");
    const dashed = byId("territoryDashed");
    const dots = byId("territoryDots");
    const cross = byId("mapCross");
    const empty = byId("bMapEmpty");
    setHidden(byId("bLock"), !state.battle.hasRing);
    if (!state.battle.hasRing) {
      path.setAttribute("d", "");
      dashed.setAttribute("d", "");
      mapClipPath.setAttribute("d", "");
      dots.replaceChildren();
      cross.replaceChildren();
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    const { d, dots: points, center } = ringToSvg(state.battle.ring, MAP_VIEW.width, MAP_VIEW.height, MAP_PAD);
    path.setAttribute("d", d);
    dashed.setAttribute("d", d);
    mapClipPath.setAttribute("d", d);
    dots.replaceChildren(...points.map(([x, y]) => {
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
      circle.setAttribute("r", "2");
      return circle;
    }));
    cross.replaceChildren();
    if (center) {
      for (const [x1, y1, x2, y2] of [
        [center.x - 4, center.y, center.x + 4, center.y],
        [center.x, center.y - 4, center.x, center.y + 4]
      ]) {
        const line = document.createElementNS(SVG_NS, "line");
        line.setAttribute("x1", String(x1));
        line.setAttribute("y1", String(y1));
        line.setAttribute("x2", String(x2));
        line.setAttribute("y2", String(y2));
        cross.append(line);
      }
    }
  }
  function showMapLayer(visible) {
    const display = visible ? "" : "none";
    mapImage.style.display = display;
    mapShade.style.display = display;
  }
  function clearMapImage() {
    mapImage.removeAttribute("href");
    mapImage.removeAttributeNS(XLINK_NS, "href");
  }
  function renderMapHint(text) {
    if (!mapHint) {
      return;
    }
    setHidden(mapHint, !text);
    if (text) {
      mapHint.textContent = text;
    }
  }
  function renderMapPhoto() {
    var _a, _b;
    const url = typeof state.mapImageUrl === "string" ? state.mapImageUrl.trim() : "";
    const ring = (_b = (_a = state.battle) == null ? void 0 : _a.ring) != null ? _b : [];
    const ringPoints = ring.length >= 3 ? ringToSvg(ring, MAP_VIEW.width, MAP_VIEW.height, MAP_PAD).points : [];
    const ui = resolveMapUi({ phase: state.mapPhase, url, points: ringPoints, showMap: state.showMap });
    renderMapHint(ui.hint);
    setHidden(mapLoading, !ui.showLoading);
    setHidden(mapRetryBtn, !(ui.retryable && !state.mapRetryUsed));
    mapSwitch.disabled = ui.disabled;
    mapSwitch.setAttribute("aria-checked", String(ui.checked));
    mapSwitch.classList.toggle("is-on", ui.checked);
    if (!ui.showImage) {
      showMapLayer(false);
      clearMapImage();
      return;
    }
    const rect = placeMapImage(state.mapFrame, ringPoints, MAP_VIEW);
    mapImage.setAttribute("x", rect.x.toFixed(2));
    mapImage.setAttribute("y", rect.y.toFixed(2));
    mapImage.setAttribute("width", rect.width.toFixed(2));
    mapImage.setAttribute("height", rect.height.toFixed(2));
    mapImage.setAttribute("href", url);
    mapImage.setAttributeNS(XLINK_NS, "xlink:href", url);
    showMapLayer(true);
  }
  function withTimeout2(promise, ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error("MAP_TIMEOUT");
        error.code = "MAP_TIMEOUT";
        reject(error);
      }, ms);
      Promise.resolve(promise).then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        }
      );
    });
  }
  function startMapLoad(isRetry = false) {
    if (!state.battle) {
      return;
    }
    state.mapPhase = MAP_PHASE.idle;
    renderMapPhoto();
    let settled = false;
    let graceTimer = null;
    if (isRetry) {
      state.mapPhase = MAP_PHASE.loading;
      renderMapPhoto();
      bridge.track("battle_map_loading", { territoryId: state.battle.id, retry: true });
    } else {
      graceTimer = setTimeout(() => {
        if (settled) {
          return;
        }
        state.mapPhase = MAP_PHASE.loading;
        renderMapPhoto();
        bridge.track("battle_map_loading", { territoryId: state.battle.id, retry: false });
      }, MAP_LOADING_GRACE_MS);
    }
    withTimeout2(bridge.getMap(state.battle.id), MAP_TIMEOUT_MS).then(
      (map) => {
        settled = true;
        if (graceTimer) {
          clearTimeout(graceTimer);
        }
        const url = typeof (map == null ? void 0 : map.imageUrl) === "string" && map.imageUrl.trim() ? map.imageUrl : typeof (map == null ? void 0 : map.dataUrl) === "string" && map.dataUrl.trim() ? map.dataUrl : null;
        state.mapImageUrl = url;
        state.mapFrame = normalizeMapFrame(map);
        state.mapPhase = url ? MAP_PHASE.ready : MAP_PHASE.failed;
        renderMapPhoto();
        bridge.track(url ? "battle_map_ready" : "battle_map_failed", {
          territoryId: state.battle.id,
          reason: url ? "ok" : "empty",
          hasUrl: Boolean(url),
          points: state.mapFrame.points.length,
          width: state.mapFrame.width,
          height: state.mapFrame.height
        });
      },
      (error) => {
        var _a, _b;
        settled = true;
        if (graceTimer) {
          clearTimeout(graceTimer);
        }
        state.mapImageUrl = null;
        state.mapFrame = normalizeMapFrame(null);
        state.mapPhase = MAP_PHASE.failed;
        renderMapPhoto();
        bridge.track("battle_map_failed", {
          territoryId: state.battle.id,
          reason: (error == null ? void 0 : error.code) === "MAP_TIMEOUT" ? "timeout" : "error",
          message: String((_b = (_a = error == null ? void 0 : error.message) != null ? _a : error) != null ? _b : "")
        });
      }
    );
  }
  function retryMap() {
    var _a, _b;
    if (state.mapRetryUsed || state.mapPhase !== MAP_PHASE.failed) {
      return;
    }
    state.mapRetryUsed = true;
    bridge.track("battle_map_retry", { territoryId: (_b = (_a = state.battle) == null ? void 0 : _a.id) != null ? _b : "" });
    startMapLoad(true);
  }
  function render() {
    const { battle } = state;
    if (!battle) {
      return;
    }
    card.setAttribute("aria-busy", "false");
    setHidden(byId("loadingState"), true);
    setHidden(byId("errorState"), true);
    setText(byId("metaTime"), formatClock());
    setText(byId("bAreaKm"), battle.areaKm2);
    setText(byId("bName"), battle.name);
    setText(byId("bEmblem"), battle.emblem);
    setText(byId("bStatClosures"), String(battle.revision));
    setText(byId("bStatHeld"), `${battle.heldDays} 天`);
    setText(byId("bStatPerimeter"), battle.perimeterText);
    setText(byId("bMapMeta"), battle.coordinateText.replace(/^([\d.]+)° N \/ ([\d.]+)° E$/, "N $1° / E $2°"));
    renderSerial();
    renderStyleCopy();
    renderOwner();
    renderMap();
    renderMapPhoto();
    shareLink.href = `share.html?id=${encodeURIComponent(battle.id)}&style=${state.style}`;
  }
  function showError(error) {
    card.setAttribute("aria-busy", "false");
    setHidden(byId("loadingState"), true);
    setHidden(byId("errorState"), false);
    setText(byId("errorText"), (error == null ? void 0 : error.code) === "BATTLE_NOT_FOUND" ? "这块领地还没有战报。" : "网络不稳定，战报没打开。");
  }
  async function load() {
    probeBridge("load");
    state.mapRetryUsed = false;
    setHidden(byId("errorState"), true);
    setHidden(byId("loadingState"), false);
    card.setAttribute("aria-busy", "true");
    try {
      const raw = await bridge.getBattle(territoryId);
      state.battle = normalizeBattle(raw);
      render();
      bridge.track("battle_view", { territoryId: state.battle.id, style: state.style });
      if (state.battle.mapImageUrl) {
        state.mapImageUrl = state.battle.mapImageUrl;
        state.mapFrame = normalizeMapFrame(null);
        state.mapPhase = MAP_PHASE.ready;
        renderMapPhoto();
      } else {
        startMapLoad(false);
      }
    } catch (error) {
      if (isPreviewMode()) {
        try {
          const { getMockBattle: getMockBattle2 } = await Promise.resolve().then(() => (init_mock_battle(), mock_battle_exports));
          state.battle = normalizeBattle(getMockBattle2(territoryId));
          render();
          startMapLoad(false);
          toast("预览数据", { tone: "info" });
          return;
        } catch {
        }
      }
      showError(error);
    }
  }
  async function save() {
    if (!state.battle) {
      return;
    }
    probeBridge("save");
    setButtonBusy(saveBtn, true, "正在导出…");
    try {
      const result = await exportBattle({
        bridge,
        node: card,
        selector: "#battleCard",
        format: "3:4",
        scale: 3,
        fallbackLines: [
          state.battle.name,
          `${state.battle.areaKm2} km² · AREA SECURED`,
          `${state.battle.sportName} · ${state.battle.dateText}`
        ]
      });
      const mode = (result == null ? void 0 : result.mode) || "native-capture";
      await bridge.saveImage(result.dataUrl);
      bridge.track("battle_save", { format: "3:4", mode, territoryId: state.battle.id });
      if (mode === "fallback-solid") {
        toast("已保存（纯色卡面）", { tone: "info" });
      } else {
        toast("已保存到相册");
      }
    } catch (error) {
      reportSaveError("save", error);
      toast((error == null ? void 0 : error.code) === "EXPORT_NODE_MISSING" ? "卡面还没准备好" : "保存失败，请重试", { tone: "error" });
    } finally {
      setButtonBusy(saveBtn, false);
    }
  }
  async function share() {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
    probeBridge("share");
    setButtonBusy(shareLink, true, "正在准备…");
    try {
      const result = await exportBattle({
        bridge,
        node: card,
        selector: "#battleCard",
        format: "3:4",
        scale: 3,
        fallbackLines: [
          (_b = (_a = state.battle) == null ? void 0 : _a.name) != null ? _b : "圈地运动 · 战报",
          `${(_d = (_c = state.battle) == null ? void 0 : _c.areaKm2) != null ? _d : ""} km² · AREA SECURED`,
          `${(_f = (_e = state.battle) == null ? void 0 : _e.sportName) != null ? _f : ""} · ${(_h = (_g = state.battle) == null ? void 0 : _g.dateText) != null ? _h : ""}`
        ]
      });
      const mode = (result == null ? void 0 : result.mode) || "native-capture";
      await bridge.shareImage(result.dataUrl, "我的圈地运动战报");
      bridge.track("battle_share", { format: "3:4", mode, territoryId: (_j = (_i = state.battle) == null ? void 0 : _i.id) != null ? _j : "" });
    } catch (error) {
      reportSaveError("share", error);
      toast("分享失败，请重试", { tone: "error" });
    } finally {
      setButtonBusy(shareLink, false);
    }
  }
  function bind() {
    for (const chip of document.querySelectorAll("[data-style]")) {
      chip.addEventListener("click", () => {
        setStyle(chip.dataset.style);
        bridge.track("battle_style", { style: state.style });
      });
    }
    byId("mapSwitch").addEventListener("click", () => {
      if (mapSwitch.disabled) {
        return;
      }
      state.showMap = !state.showMap;
      renderMapPhoto();
      bridge.track("battle_map_toggle", { on: state.showMap });
    });
    if (mapRetryBtn) {
      mapRetryBtn.addEventListener("click", retryMap);
    }
    byId("nameSwitch").addEventListener("click", () => {
      state.showName = !state.showName;
      renderOwner();
      bridge.track("battle_name_toggle", { on: state.showName });
    });
    byId("retryBtn").addEventListener("click", load);
    byId("saveBtn").addEventListener("click", save);
    shareLink.addEventListener("click", (event) => {
      event.preventDefault();
      share();
    });
    byId("backBtn").addEventListener("click", () => {
      if (bridge.isNative) {
        bridge.openNative("back");
      } else {
        history.length > 1 ? history.back() : location.href = "../../index.html";
      }
    });
    byId("moreBtn").addEventListener("click", () => {
      if (bridge.isNative) {
        bridge.openNative("battle.more");
      } else {
        toast("更多功能在 App 内打开");
      }
    });
  }
  async function boot() {
    setStyle(state.style);
    bind();
    await bridge.ready().catch(() => null);
    await load();
  }
  boot();
})();
