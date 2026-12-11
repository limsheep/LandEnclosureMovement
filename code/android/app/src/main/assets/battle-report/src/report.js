import { createBridge } from './bridge.js';
import { exportBattle } from './export-flow.js';
import { normalizeBattle, ringToSvg, formatSport, formatDate } from './battle-model.js';
import { MAP_VIEW, MAP_PHASE, MAP_TIMEOUT_MS, MAP_LOADING_GRACE_MS, normalizeMapFrame, placeMapImage, resolveMapUi } from './battle-map.js';
import { byId, setText, setHidden, toast, setButtonBusy, formatClock, isPreviewMode } from './ui.js';

const bridge = createBridge();
const params = new URLSearchParams(location.search);
const territoryId = params.get('id') || params.get('territoryId') || undefined;
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const MAP_PAD = 18;

const card = byId('battleCard');
const mapNode = byId('bMap');
const mapImage = byId('bMapImg');
const mapShade = byId('bMapShade');
const mapClipPath = byId('terrClipPath');
const mapSwitch = byId('mapSwitch');
const mapHint = byId('mapHint');
const mapLoading = byId('bMapLoading');
const mapRetryBtn = byId('mapRetryBtn');
const nameSwitch = byId('nameSwitch');
const saveBtn = byId('saveBtn');
const shareLink = byId('shareLink');

const state = {
  battle: null,
  style: params.get('style') === 'blueprint' ? 'blueprint' : 'signal',
  showMap: true,
  showName: true,
  mapImageUrl: null,
  mapFrame: normalizeMapFrame(null),
  // idle → loading → ready / failed：开关与加载态都按这个阶段渲染，避免首帧就点亮。
  mapPhase: MAP_PHASE.idle,
  mapRetryUsed: false
};

let bridgeProbed = false;

/**
 * 一次性桥探针：容器里 javaScriptProxy 到底注入了什么方法，只靠原生侧日志看不全。
 * 结果同时进 hilog（console → onConsole）和原生 track（cacheDir/battle_map_debug.log）。
 */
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
  console.info('[battle] battle_bridge_probe ' + JSON.stringify(probe));
  bridge.track('battle_bridge_probe', probe);
}

function errorInfo(step, error) {
  return {
    step,
    code: String(error?.code ?? ''),
    name: String(error?.name ?? ''),
    message: String(error?.message ?? error ?? ''),
    stack: String(error?.stack ?? '').split('\n').slice(0, 2).join(' | ')
  };
}

/** 保存/分享失败必须留下可追踪证据：console.error 进 hilog，track 进原生日志文件。 */
function reportSaveError(step, error) {
  const info = errorInfo(step, error);
  console.error('[battle] battle_save_error ' + JSON.stringify(info));
  bridge.track('battle_save_error', info);
}

function setStyle(style) {
  state.style = style;
  card.classList.toggle('b-card--blueprint', style === 'blueprint');
  for (const chip of document.querySelectorAll('[data-style]')) {
    const active = chip.dataset.style === style;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', String(active));
  }
  setHidden(byId('blueprintStrip'), style !== 'blueprint');
  if (state.battle) {
    renderStyleCopy();
    renderSerial();
  }
}

function renderStyleCopy() {
  const battle = state.battle;
  const isBlueprint = state.style === 'blueprint';
  byId('metaKicker').textContent = isBlueprint ? 'SURVEY / BLUEPRINT' : 'SIGNAL / FIELD REPORT';
  byId('pageTitle').innerHTML = isBlueprint ? '把一块地，<br>画成一张图。' : '这一块，<br>归你了。';
  byId('pageLede').textContent = isBlueprint
    ? '同一份结算数据，换成测绘的语言：界址、面积、周长。数字不变，看法变了。'
    : `这次${battle.sportName}，在${battle.name}收口。数字来自结算记录，不是估算。`;
  setText(byId('bSport'), formatSport(battle.sport, state.style));
  setText(byId('bBrand'), isBlueprint ? 'SURVEY DIVISION' : 'TERRITORY DIVISION');
  setText(byId('bLockText'), isBlueprint ? '界址已确认' : 'TERRITORY LOCKED');
  document.querySelector('.b-tagline').textContent = isBlueprint ? '量算：球面近似 · 取整到米。' : '每一块地，都有出处。';
  setText(byId('bFooterLeft'), isBlueprint ? '制图局 / SURVEY DIVISION' : '制图局 / TERRITORY DIVISION');
  setText(byId('bAreaSub'), isBlueprint
    ? `${battle.areaExact} m² · 图幅 1:2 000`
    : `${battle.areaExact} m² · AREA SECURED`);
  setText(byId('bSerialSub'), isBlueprint ? `图幅 ${battle.ghost} · 已落印` : `FIELD REPORT · ${battle.serial}`);
  setText(byId('bFooterRight'), `NO. ${battle.code.replace(/^T-/, '')}`);
  byId('bpFig').textContent = '1:2 000';
  byId('bpDatum').textContent = 'WGS84';
  byId('bpPoints').textContent = String(battle.ring.length);
}

function renderSerial() {
  if (!state.battle) {
    return;
  }
  const { battle } = state;
  setText(byId('bSerial'), battle.code);
  setText(byId('bGhost'), battle.ghost);
  setText(byId('bSerialSub'), state.style === 'blueprint'
    ? `图幅 ${battle.ghost} · 已落印`
    : `FIELD REPORT · ${battle.serial}`);
}

function renderOwner() {
  if (!state.battle) {
    return;
  }
  const { battle } = state;
  const date = formatDate(battle.acquiredAt);
  const owner = state.showName
    ? `${battle.owner.nickname} · ${battle.owner.shortCode || '—'} · ${date} 落印`
    : `匿名跑者 · ${date} 落印`;
  setText(byId('bOwner'), owner);
  nameSwitch.setAttribute('aria-checked', String(state.showName));
  nameSwitch.classList.toggle('is-on', state.showName);
}

function renderMap() {
  if (!state.battle) {
    return;
  }
  const path = byId('territoryPath');
  const dashed = byId('territoryDashed');
  const dots = byId('territoryDots');
  const cross = byId('mapCross');
  const empty = byId('bMapEmpty');
  setHidden(byId('bLock'), !state.battle.hasRing);

  if (!state.battle.hasRing) {
    path.setAttribute('d', '');
    dashed.setAttribute('d', '');
    mapClipPath.setAttribute('d', '');
    dots.replaceChildren();
    cross.replaceChildren();
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  const { d, dots: points, center } = ringToSvg(state.battle.ring, MAP_VIEW.width, MAP_VIEW.height, MAP_PAD);
  path.setAttribute('d', d);
  dashed.setAttribute('d', d);
  // 裁切与描边共用同一条 d：底图只在领地轮廓里出现，边界严丝合缝。
  mapClipPath.setAttribute('d', d);
  dots.replaceChildren(...points.map(([x, y]) => {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', String(x));
    circle.setAttribute('cy', String(y));
    circle.setAttribute('r', '2');
    return circle;
  }));
  cross.replaceChildren();
  if (center) {
    for (const [x1, y1, x2, y2] of [
      [center.x - 4, center.y, center.x + 4, center.y],
      [center.x, center.y - 4, center.x, center.y + 4]
    ]) {
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(x1));
      line.setAttribute('y1', String(y1));
      line.setAttribute('x2', String(x2));
      line.setAttribute('y2', String(y2));
      cross.append(line);
    }
  }
}

/** 底图 <image> 与压暗层都是 SVG 节点，没有 .hidden，统一走 style.display。 */
function showMapLayer(visible) {
  const display = visible ? '' : 'none';
  mapImage.style.display = display;
  mapShade.style.display = display;
}

function clearMapImage() {
  mapImage.removeAttribute('href');
  mapImage.removeAttributeNS(XLINK_NS, 'href');
}

/** 开关旁的一句可读提示：加载中 / 取不到底图 / 没有轮廓，别让用户对着灰开关猜。 */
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
  const url = typeof state.mapImageUrl === 'string' ? state.mapImageUrl.trim() : '';
  const ring = state.battle?.ring ?? [];
  const ringPoints = ring.length >= 3
    ? ringToSvg(ring, MAP_VIEW.width, MAP_VIEW.height, MAP_PAD).points
    : [];
  const ui = resolveMapUi({ phase: state.mapPhase, url, points: ringPoints, showMap: state.showMap });

  renderMapHint(ui.hint);
  setHidden(mapLoading, !ui.showLoading);
  setHidden(mapRetryBtn, !(ui.retryable && !state.mapRetryUsed));
  mapSwitch.disabled = ui.disabled;
  mapSwitch.setAttribute('aria-checked', String(ui.checked));
  mapSwitch.classList.toggle('is-on', ui.checked);

  if (!ui.showImage) {
    showMapLayer(false);
    clearMapImage();
    return;
  }
  const rect = placeMapImage(state.mapFrame, ringPoints, MAP_VIEW);
  mapImage.setAttribute('x', rect.x.toFixed(2));
  mapImage.setAttribute('y', rect.y.toFixed(2));
  mapImage.setAttribute('width', rect.width.toFixed(2));
  mapImage.setAttribute('height', rect.height.toFixed(2));
  mapImage.setAttribute('href', url);
  mapImage.setAttributeNS(XLINK_NS, 'xlink:href', url);
  showMapLayer(true);
}

/** getMap 可能永远 pending（安卓同步桥最长 6s），H5 再超时就转 failed，允许重试一次。 */
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error('MAP_TIMEOUT');
      error.code = 'MAP_TIMEOUT';
      reject(error);
    }, ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}

function startMapLoad(isRetry = false) {
  if (!state.battle) {
    return;
  }
  // 缓存命中时 getMap 很快回，首帧保持静默（开关仍置灰），避免骨架闪一下；
  // 首次拼接未缓存才在 grace 之后切到 loading 骨架。重试则立即给加载反馈。
  state.mapPhase = MAP_PHASE.idle;
  renderMapPhoto();
  let settled = false;
  let graceTimer = null;
  if (isRetry) {
    state.mapPhase = MAP_PHASE.loading;
    renderMapPhoto();
    bridge.track('battle_map_loading', { territoryId: state.battle.id, retry: true });
  } else {
    graceTimer = setTimeout(() => {
      if (settled) {
        return;
      }
      state.mapPhase = MAP_PHASE.loading;
      renderMapPhoto();
      bridge.track('battle_map_loading', { territoryId: state.battle.id, retry: false });
    }, MAP_LOADING_GRACE_MS);
  }
  withTimeout(bridge.getMap(state.battle.id), MAP_TIMEOUT_MS).then(
    (map) => {
      settled = true;
      if (graceTimer) {
        clearTimeout(graceTimer);
      }
      const url = typeof map?.imageUrl === 'string' && map.imageUrl.trim()
        ? map.imageUrl
        : (typeof map?.dataUrl === 'string' && map.dataUrl.trim() ? map.dataUrl : null);
      state.mapImageUrl = url;
      state.mapFrame = normalizeMapFrame(map);
      state.mapPhase = url ? MAP_PHASE.ready : MAP_PHASE.failed;
      renderMapPhoto();
      bridge.track(url ? 'battle_map_ready' : 'battle_map_failed', {
        territoryId: state.battle.id,
        reason: url ? 'ok' : 'empty',
        hasUrl: Boolean(url),
        points: state.mapFrame.points.length,
        width: state.mapFrame.width,
        height: state.mapFrame.height
      });
    },
    (error) => {
      settled = true;
      if (graceTimer) {
        clearTimeout(graceTimer);
      }
      state.mapImageUrl = null;
      state.mapFrame = normalizeMapFrame(null);
      state.mapPhase = MAP_PHASE.failed;
      renderMapPhoto();
      bridge.track('battle_map_failed', {
        territoryId: state.battle.id,
        reason: error?.code === 'MAP_TIMEOUT' ? 'timeout' : 'error',
        message: String(error?.message ?? error ?? '')
      });
    }
  );
}

function retryMap() {
  if (state.mapRetryUsed || state.mapPhase !== MAP_PHASE.failed) {
    return;
  }
  state.mapRetryUsed = true;
  bridge.track('battle_map_retry', { territoryId: state.battle?.id ?? '' });
  startMapLoad(true);
}

function render() {
  const { battle } = state;
  if (!battle) {
    return;
  }
  card.setAttribute('aria-busy', 'false');
  setHidden(byId('loadingState'), true);
  setHidden(byId('errorState'), true);
  setText(byId('metaTime'), formatClock());
  setText(byId('bAreaKm'), battle.areaKm2);
  setText(byId('bName'), battle.name);
  setText(byId('bEmblem'), battle.emblem);
  setText(byId('bStatClosures'), String(battle.revision));
  setText(byId('bStatHeld'), `${battle.heldDays} 天`);
  setText(byId('bStatPerimeter'), battle.perimeterText);
  setText(byId('bMapMeta'), battle.coordinateText
    .replace(/^([\d.]+)° N \/ ([\d.]+)° E$/, 'N $1° / E $2°'));
  renderSerial();
  renderStyleCopy();
  renderOwner();
  renderMap();
  renderMapPhoto();
  shareLink.href = `share.html?id=${encodeURIComponent(battle.id)}&style=${state.style}`;
}

function showError(error) {
  card.setAttribute('aria-busy', 'false');
  setHidden(byId('loadingState'), true);
  setHidden(byId('errorState'), false);
  setText(byId('errorText'), error?.code === 'BATTLE_NOT_FOUND'
    ? '这块领地还没有战报。'
    : '网络不稳定，战报没打开。');
}

async function load() {
  probeBridge('load');
  state.mapRetryUsed = false;
  setHidden(byId('errorState'), true);
  setHidden(byId('loadingState'), false);
  card.setAttribute('aria-busy', 'true');
  try {
    const raw = await bridge.getBattle(territoryId);
    state.battle = normalizeBattle(raw);
    render();
    bridge.track('battle_view', { territoryId: state.battle.id, style: state.style });
    if (state.battle.mapImageUrl) {
      state.mapImageUrl = state.battle.mapImageUrl;
      state.mapFrame = normalizeMapFrame(null);
      state.mapPhase = MAP_PHASE.ready;
      renderMapPhoto();
    } else {
      // 首帧先进入 loading 态：开关置灰 + 圈内加载动画，不再出现「开关已亮但圈内空白」。
      startMapLoad(false);
    }
  } catch (error) {
    if (isPreviewMode()) {
      try {
        const { getMockBattle } = await import('./mock-battle.js');
        state.battle = normalizeBattle(getMockBattle(territoryId));
        render();
        startMapLoad(false);
        toast('预览数据', { tone: 'info' });
        return;
      } catch {
        // 落到错误态
      }
    }
    showError(error);
  }
}

async function save() {
  if (!state.battle) {
    return;
  }
  probeBridge('save');
  setButtonBusy(saveBtn, true, '正在导出…');
  try {
    const result = await exportBattle({
      bridge,
      node: card,
      selector: '#battleCard',
      format: '3:4',
      scale: 3,
      fallbackLines: [
        state.battle.name,
        `${state.battle.areaKm2} km² · AREA SECURED`,
        `${state.battle.sportName} · ${state.battle.dateText}`
      ]
    });
    const mode = result?.mode || 'native-capture';
    await bridge.saveImage(result.dataUrl);
    bridge.track('battle_save', { format: '3:4', mode, territoryId: state.battle.id });
    if (mode === 'fallback-solid') {
      // 容器没给截图能力时也要存得下东西，但必须让用户和日志都知道这是纯色降级。
      toast('已保存（纯色卡面）', { tone: 'info' });
    } else {
      toast('已保存到相册');
    }
  } catch (error) {
    reportSaveError('save', error);
    toast(error?.code === 'EXPORT_NODE_MISSING' ? '卡面还没准备好' : '保存失败，请重试', { tone: 'error' });
  } finally {
    setButtonBusy(saveBtn, false);
  }
}

async function share() {
  probeBridge('share');
  setButtonBusy(shareLink, true, '正在准备…');
  try {
    const result = await exportBattle({
      bridge,
      node: card,
      selector: '#battleCard',
      format: '3:4',
      scale: 3,
      fallbackLines: [
        state.battle?.name ?? '圈地运动 · 战报',
        `${state.battle?.areaKm2 ?? ''} km² · AREA SECURED`,
        `${state.battle?.sportName ?? ''} · ${state.battle?.dateText ?? ''}`
      ]
    });
    const mode = result?.mode || 'native-capture';
    await bridge.shareImage(result.dataUrl, '我的圈地运动战报');
    bridge.track('battle_share', { format: '3:4', mode, territoryId: state.battle?.id ?? '' });
  } catch (error) {
    reportSaveError('share', error);
    toast('分享失败，请重试', { tone: 'error' });
  } finally {
    setButtonBusy(shareLink, false);
  }
}
function bind() {
  for (const chip of document.querySelectorAll('[data-style]')) {
    chip.addEventListener('click', () => {
      setStyle(chip.dataset.style);
      bridge.track('battle_style', { style: state.style });
    });
  }
  byId('mapSwitch').addEventListener('click', () => {
    if (mapSwitch.disabled) {
      return;
    }
    state.showMap = !state.showMap;
    renderMapPhoto();
    bridge.track('battle_map_toggle', { on: state.showMap });
  });
  if (mapRetryBtn) {
    mapRetryBtn.addEventListener('click', retryMap);
  }
  byId('nameSwitch').addEventListener('click', () => {
    state.showName = !state.showName;
    renderOwner();
    bridge.track('battle_name_toggle', { on: state.showName });
  });
  byId('retryBtn').addEventListener('click', load);
  byId('saveBtn').addEventListener('click', save);
  shareLink.addEventListener('click', (event) => {
    event.preventDefault();
    share();
  });
  byId('backBtn').addEventListener('click', () => {
    if (bridge.isNative) {
      bridge.openNative('back');
    } else {
      history.length > 1 ? history.back() : (location.href = '../../index.html');
    }
  });
  byId('moreBtn').addEventListener('click', () => {
    if (bridge.isNative) {
      bridge.openNative('battle.more');
    } else {
      toast('更多功能在 App 内打开');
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
