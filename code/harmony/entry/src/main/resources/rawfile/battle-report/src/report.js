import { createBridge } from './bridge.js';
import { exportBattle } from './export-flow.js';
import { normalizeBattle, ringToSvg, formatSport, formatDate } from './battle-model.js';
import { byId, setText, setHidden, toast, setButtonBusy, formatClock, isPreviewMode } from './ui.js';

const bridge = createBridge();
const params = new URLSearchParams(location.search);
const territoryId = params.get('id') || params.get('territoryId') || undefined;

const card = byId('battleCard');
const mapNode = byId('bMap');
const mapPhoto = byId('bMapPhoto');
const mapSwitch = byId('mapSwitch');
const nameSwitch = byId('nameSwitch');
const saveBtn = byId('saveBtn');
const shareLink = byId('shareLink');

const state = {
  battle: null,
  style: params.get('style') === 'blueprint' ? 'blueprint' : 'signal',
  showMap: true,
  showName: true,
  mapImageUrl: null
};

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
    dots.replaceChildren();
    cross.replaceChildren();
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  const { d, dots: points, center } = ringToSvg(state.battle.ring, 320, 142, 18);
  path.setAttribute('d', d);
  dashed.setAttribute('d', d);
  dots.replaceChildren(...points.map(([x, y]) => {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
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
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(x1));
      line.setAttribute('y1', String(y1));
      line.setAttribute('x2', String(x2));
      line.setAttribute('y2', String(y2));
      cross.append(line);
    }
  }
}

function renderMapPhoto() {
  const url = state.mapImageUrl;
  if (!url || !state.showMap) {
    mapPhoto.hidden = true;
    mapPhoto.style.backgroundImage = '';
    mapSwitch.disabled = !url;
    mapSwitch.setAttribute('aria-checked', String(state.showMap && Boolean(url)));
    mapSwitch.classList.toggle('is-on', state.showMap && Boolean(url));
    return;
  }
  mapPhoto.hidden = false;
  mapPhoto.style.backgroundImage = `url("${url}")`;
  mapSwitch.disabled = false;
  mapSwitch.setAttribute('aria-checked', 'true');
  mapSwitch.classList.toggle('is-on', true);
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
  setHidden(byId('errorState'), true);
  setHidden(byId('loadingState'), false);
  card.setAttribute('aria-busy', 'true');
  try {
    const raw = await bridge.getBattle(territoryId);
    state.battle = normalizeBattle(raw);
    render();
    bridge.track('battle_view', { territoryId: state.battle.id, style: state.style });
    if (!state.battle.mapImageUrl) {
      try {
        const map = await bridge.getMap(state.battle.id);
        state.mapImageUrl = map?.imageUrl || map?.dataUrl || null;
        renderMapPhoto();
      } catch {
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
        const { getMockBattle } = await import('./mock-battle.js');
        state.battle = normalizeBattle(getMockBattle(territoryId));
        render();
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
  setButtonBusy(saveBtn, true, '正在导出…');
  console.log('[battle] save click');
  try {
    const result = await exportBattle({
      bridge,
      node: card,
      selector: '#battleCard',
      format: '3:4',
      scale: 3
    });
    console.log('[battle] export ok', result.dataUrl.length);
    await bridge.saveImage(result.dataUrl);
    console.log('[battle] save ok');
    toast('已保存到相册');
    bridge.track('battle_save', { format: '3:4', territoryId: state.battle.id });
  } catch (error) {
    const reason = [error?.code, error?.message].filter(Boolean).join(' ') || '未知错误';
    toast('保存失败：' + reason, { tone: 'error' });
  } finally {
    setButtonBusy(saveBtn, false);
  }
}

async function share() {
  setButtonBusy(shareLink, true, '正在准备…');
  try {
    const result = await exportBattle({
      bridge,
      node: card,
      selector: '#battleCard',
      format: '3:4',
      scale: 3
    });
    await bridge.shareImage(result.dataUrl, '我的圈地运动战报');
  } catch (error) {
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
    state.showMap = !state.showMap;
    renderMapPhoto();
    bridge.track('battle_map_toggle', { on: state.showMap });
  });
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
