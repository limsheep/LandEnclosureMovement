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

  // code/h5/battle-report/src/mock-battle.js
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
      name: "\u5F90\u6C47\u6EE8\u6C5F",
      emblem: "\u56FE",
      sport: "run",
      owner: {
        nickname: "\u6797",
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
    "code/h5/battle-report/src/mock-battle.js"() {
    }
  });

  // code/h5/battle-report/src/bridge.js
  init_mock_battle();

  // code/h5/battle-report/src/capture.js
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
      } catch (e) {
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

  // code/h5/battle-report/src/bridge.js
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
        throw new BridgeError("BATTLE_EMPTY", "\u6218\u62A5\u6570\u636E\u4E3A\u7A7A");
      }
      return result;
    }
    async getMap(territoryId2) {
      try {
        return await callMethod(this.native, "battle.map", { territoryId: territoryId2 }, 5e3);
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
        throw new BridgeError("EXPORT_EMPTY", "\u5BFC\u51FA\u7ED3\u679C\u4E3A\u7A7A");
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
      } catch (e) {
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
          `\u6218\u62A5\u52A0\u8F7D\u5931\u8D25\uFF1A${response.status}`
        );
      }
      return response.json();
    }
    async getMap() {
      return null;
    }
    async export(options) {
      if (!(options == null ? void 0 : options.node)) {
        throw new BridgeError("EXPORT_NODE_MISSING", "\u6D4F\u89C8\u5668\u5BFC\u51FA\u7F3A\u5C11\u5361\u9762\u8282\u70B9");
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
        await navigator.share({ files: [file], text, title: "\u5708\u5730\u8FD0\u52A8 \xB7 \u6218\u62A5" });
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
        throw new BridgeError("BATTLE_EMPTY", "\u6218\u62A5\u6570\u636E\u4E3A\u7A7A");
      }
      return value;
    }
    async getMap(territoryId2) {
      const raw = await this.native.getMap(territoryId2 || "");
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    }
    async export(options) {
      if (typeof this.native.capturePage === "function") {
        return { dataUrl: await this.native.capturePage(JSON.stringify(options?.rect ?? {})) };
      }
      if (!(options == null ? void 0 : options.node)) {
        throw new BridgeError("EXPORT_EMPTY", "\u5BFC\u51FA\u8282\u70B9\u4E3A\u7A7A");
      }
      return { dataUrl: await nodeToPng(options.node, options) };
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
      } catch (e) {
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

  // code/h5/battle-report/src/export-flow.js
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
    background = "#070a08"
  }) {
    const spec = FORMATS[format];
    if (!spec) {
      throw Object.assign(new Error(`\u4E0D\u652F\u6301\u5BFC\u51FA\u6BD4\u4F8B\uFF1A${format}`), { code: "EXPORT_FORMAT_UNSUPPORTED" });
    }
    if (!node) {
      throw Object.assign(new Error("\u7F3A\u5C11\u5361\u9762\u8282\u70B9"), { code: "EXPORT_NODE_MISSING" });
    }
    try { node.scrollIntoView({ block: 'start' }); } catch {}
    await new Promise((resolve) => setTimeout(resolve, 80));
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
            throw Object.assign(new Error("\u5BFC\u51FA\u7ED3\u679C\u4E3A\u7A7A"), { code: "EXPORT_EMPTY" });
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

  // code/h5/battle-report/src/battle-model.js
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
      return "\u2014";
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
      return "\u2014";
    }
    return `${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
  }
  function formatSport(sport, style = "signal") {
    var _a;
    const map = {
      run: style === "blueprint" ? "RUN / \u754C\u5740\u5DF2\u786E\u8BA4" : "RUN / SEALED",
      ride: style === "blueprint" ? "RIDE / \u754C\u5740\u5DF2\u786E\u8BA4" : "RIDE / SEALED",
      walk: style === "blueprint" ? "WALK / \u754C\u5740\u5DF2\u786E\u8BA4" : "WALK / SEALED"
    };
    return (_a = map[sport]) != null ? _a : map.run;
  }
  function sportName(sport) {
    var _a;
    return (_a = { run: "\u8DD1\u6B65", ride: "\u9A91\u884C", walk: "\u6B65\u884C" }[sport]) != null ? _a : "\u8FD0\u52A8";
  }
  function approximateCoordinate(ring) {
    if (!Array.isArray(ring) || ring.length === 0) {
      return "\u2014";
    }
    const sum = ring.reduce(
      (acc, [lng2, lat2]) => ({ lng: acc.lng + lng2, lat: acc.lat + lat2 }),
      { lng: 0, lat: 0 }
    );
    const lat = sum.lat / ring.length;
    const lng = sum.lng / ring.length;
    return `${lat.toFixed(1)}\xB0 N / ${lng.toFixed(1)}\xB0 E`;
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
      name: String(territory.name || "\u672A\u547D\u540D\u9886\u5730"),
      emblem: String(territory.emblem || "\u56FE"),
      sport,
      sportName: sportName(sport),
      owner: {
        nickname: String(owner.nickname || "\u533F\u540D\u8DD1\u8005"),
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

  // code/h5/battle-report/src/ui.js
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
  function setButtonBusy(button, busy, busyLabel = "\u5904\u7406\u4E2D\u2026") {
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

  // code/h5/battle-report/src/report.js
  var bridge = createBridge();
  var params = new URLSearchParams(location.search);
  var territoryId = params.get("id") || params.get("territoryId") || void 0;
  var card = byId("battleCard");
  var mapNode = byId("bMap");
  var mapPhoto = byId("bMapPhoto");
  var mapSwitch = byId("mapSwitch");
  var nameSwitch = byId("nameSwitch");
  var saveBtn = byId("saveBtn");
  var shareLink = byId("shareLink");
  var state = {
    battle: null,
    style: params.get("style") === "blueprint" ? "blueprint" : "signal",
    showMap: true,
    showName: true,
    mapImageUrl: null
  };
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
    byId("pageTitle").innerHTML = isBlueprint ? "\u628A\u4E00\u5757\u5730\uFF0C<br>\u753B\u6210\u4E00\u5F20\u56FE\u3002" : "\u8FD9\u4E00\u5757\uFF0C<br>\u5F52\u4F60\u4E86\u3002";
    byId("pageLede").textContent = isBlueprint ? "\u540C\u4E00\u4EFD\u7ED3\u7B97\u6570\u636E\uFF0C\u6362\u6210\u6D4B\u7ED8\u7684\u8BED\u8A00\uFF1A\u754C\u5740\u3001\u9762\u79EF\u3001\u5468\u957F\u3002\u6570\u5B57\u4E0D\u53D8\uFF0C\u770B\u6CD5\u53D8\u4E86\u3002" : `\u8FD9\u6B21${battle.sportName}\uFF0C\u5728${battle.name}\u6536\u53E3\u3002\u6570\u5B57\u6765\u81EA\u7ED3\u7B97\u8BB0\u5F55\uFF0C\u4E0D\u662F\u4F30\u7B97\u3002`;
    setText(byId("bSport"), formatSport(battle.sport, state.style));
    setText(byId("bBrand"), isBlueprint ? "SURVEY DIVISION" : "TERRITORY DIVISION");
    setText(byId("bLockText"), isBlueprint ? "\u754C\u5740\u5DF2\u786E\u8BA4" : "TERRITORY LOCKED");
    document.querySelector(".b-tagline").textContent = isBlueprint ? "\u91CF\u7B97\uFF1A\u7403\u9762\u8FD1\u4F3C \xB7 \u53D6\u6574\u5230\u7C73\u3002" : "\u6BCF\u4E00\u5757\u5730\uFF0C\u90FD\u6709\u51FA\u5904\u3002";
    setText(byId("bFooterLeft"), isBlueprint ? "\u5236\u56FE\u5C40 / SURVEY DIVISION" : "\u5236\u56FE\u5C40 / TERRITORY DIVISION");
    setText(byId("bAreaSub"), isBlueprint ? `${battle.areaExact} m\xB2 \xB7 \u56FE\u5E45 1:2 000` : `${battle.areaExact} m\xB2 \xB7 AREA SECURED`);
    setText(byId("bSerialSub"), isBlueprint ? `\u56FE\u5E45 ${battle.ghost} \xB7 \u5DF2\u843D\u5370` : `FIELD REPORT \xB7 ${battle.serial}`);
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
    setText(byId("bSerialSub"), state.style === "blueprint" ? `\u56FE\u5E45 ${battle.ghost} \xB7 \u5DF2\u843D\u5370` : `FIELD REPORT \xB7 ${battle.serial}`);
  }
  function renderOwner() {
    if (!state.battle) {
      return;
    }
    const { battle } = state;
    const date = formatDate(battle.acquiredAt);
    const owner = state.showName ? `${battle.owner.nickname} \xB7 ${battle.owner.shortCode || "\u2014"} \xB7 ${date} \u843D\u5370` : `\u533F\u540D\u8DD1\u8005 \xB7 ${date} \u843D\u5370`;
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
      dots.replaceChildren();
      cross.replaceChildren();
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    const { d, dots: points, center } = ringToSvg(state.battle.ring, 320, 142, 18);
    path.setAttribute("d", d);
    dashed.setAttribute("d", d);
    dots.replaceChildren(...points.map(([x, y]) => {
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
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
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", String(x1));
        line.setAttribute("y1", String(y1));
        line.setAttribute("x2", String(x2));
        line.setAttribute("y2", String(y2));
        cross.append(line);
      }
    }
  }
  function renderMapPhoto() {
    const url = state.mapImageUrl;
    if (!url || !state.showMap) {
      mapPhoto.hidden = true;
      mapPhoto.style.backgroundImage = "";
      mapSwitch.disabled = false;
      mapSwitch.setAttribute("aria-checked", String(state.showMap));
      mapSwitch.classList.toggle("is-on", state.showMap);
      return;
    }
    mapPhoto.hidden = false;
    mapPhoto.style.backgroundImage = `url("${url}")`;
    mapSwitch.disabled = false;
    mapSwitch.setAttribute("aria-checked", "true");
    mapSwitch.classList.toggle("is-on", true);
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
    setText(byId("bStatHeld"), `${battle.heldDays} \u5929`);
    setText(byId("bStatPerimeter"), battle.perimeterText);
    setText(byId("bMapMeta"), battle.coordinateText.replace(/^([\d.]+)° N \/ ([\d.]+)° E$/, "N $1\xB0 / E $2\xB0"));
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
    setText(byId("errorText"), (error == null ? void 0 : error.code) === "BATTLE_NOT_FOUND" ? "\u8FD9\u5757\u9886\u5730\u8FD8\u6CA1\u6709\u6218\u62A5\u3002" : "\u7F51\u7EDC\u4E0D\u7A33\u5B9A\uFF0C\u6218\u62A5\u6CA1\u6253\u5F00\u3002");
  }
  async function load() {
    setHidden(byId("errorState"), true);
    setHidden(byId("loadingState"), false);
    card.setAttribute("aria-busy", "true");
    try {
      const raw = await bridge.getBattle(territoryId);
      state.battle = normalizeBattle(raw);
      render();
      bridge.track("battle_view", { territoryId: state.battle.id, style: state.style });
      if (!state.battle.mapImageUrl) {
        try {
          const map = await bridge.getMap(state.battle.id);
          state.mapImageUrl = (map == null ? void 0 : map.imageUrl) || (map == null ? void 0 : map.dataUrl) || null;
          renderMapPhoto();
        } catch (e) {
          state.mapImageUrl = null;
          renderMapPhoto();
        }
      } else {
        state.mapImageUrl = state.battle.mapImageUrl;
        renderMapPhoto();
      }
    } catch (error) {
      if (isPreviewMode()) {
        try {
          const { getMockBattle: getMockBattle2 } = await Promise.resolve().then(() => (init_mock_battle(), mock_battle_exports));
          state.battle = normalizeBattle(getMockBattle2(territoryId));
          render();
          toast("\u9884\u89C8\u6570\u636E", { tone: "info" });
          return;
        } catch (e) {
        }
      }
      showError(error);
    }
  }
  async function save() {
    if (!state.battle) {
      return;
    }
    setButtonBusy(saveBtn, true, "\u6B63\u5728\u5BFC\u51FA\u2026");
    console.log("[battle] save click");
    try {
      const result = await exportBattle({
        bridge,
        node: card,
        selector: "#battleCard",
        format: "3:4",
        scale: 3
      });
      console.log("[battle] export ok", result.dataUrl.length);
      await bridge.saveImage(result.dataUrl);
      console.log("[battle] save ok");
      toast("\u5DF2\u4FDD\u5B58\u5230\u76F8\u518C");
      bridge.track("battle_save", { format: "3:4", territoryId: state.battle.id });
    } catch (error) {
      toast((error == null ? void 0 : error.code) === "EXPORT_NODE_MISSING" ? "\u5361\u9762\u8FD8\u6CA1\u51C6\u5907\u597D" : "\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5", { tone: "error" });
    } finally {
      setButtonBusy(saveBtn, false);
    }
  }
  async function share() {
    setButtonBusy(shareLink, true, "\u6B63\u5728\u51C6\u5907\u2026");
    try {
      const result = await exportBattle({
        bridge,
        node: card,
        selector: "#battleCard",
        format: "3:4",
        scale: 3
      });
      await bridge.shareImage(result.dataUrl, "\u6211\u7684\u5708\u5730\u8FD0\u52A8\u6218\u62A5");
    } catch (error) {
      toast("\u5206\u4EAB\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5", { tone: "error" });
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
      state.showMap = !state.showMap;
      renderMapPhoto();
      bridge.track("battle_map_toggle", { on: state.showMap });
    });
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
        toast("\u66F4\u591A\u529F\u80FD\u5728 App \u5185\u6253\u5F00");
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
