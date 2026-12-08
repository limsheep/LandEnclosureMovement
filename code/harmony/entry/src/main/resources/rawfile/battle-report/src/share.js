import { createBridge } from './bridge.js';
import { exportBattle, FORMATS } from './export-flow.js';
import { normalizeBattle, ringToSvg, formatDate } from './battle-model.js';
import { byId, setText, setHidden, toast, setButtonBusy, isPreviewMode } from './ui.js';

const bridge = createBridge();
const params = new URLSearchParams(location.search);
const territoryId = params.get('id') || params.get('territoryId') || undefined;

const card = byId('storyCard');
const saveBtn = byId('saveShareBtn');
const shareBtn = byId('shareBtn');
const backLink = byId('backLink');
const backToReport = byId('backToReport');

const state = {
  battle: null,
  format: ['3:4', '9:16', '1:1'].includes(params.get('format')) ? params.get('format') : '9:16'
};

function renderFormat() {
  card.dataset.format = state.format;
  setText(byId('shareMeta'), `${FORMATS[state.format].label} · ${FORMATS[state.format].width}×${FORMATS[state.format].height}`);
  for (const chip of document.querySelectorAll('[data-format]')) {
    const active = chip.dataset.format === state.format;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', String(active));
  }
}

function renderMap(battle) {
  const path = byId('sTerritoryPath');
  const dots = byId('sTerritoryDots');
  const cross = byId('sMapCross');
  const empty = byId('sMapEmpty');
  if (!battle.hasRing) {
    path.setAttribute('d', '');
    dots.replaceChildren();
    cross.replaceChildren();
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  const { d, dots: points, center } = ringToSvg(battle.ring, 260, 180, 26);
  path.setAttribute('d', d);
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

function render() {
  const { battle } = state;
  if (!battle) {
    return;
  }
  card.setAttribute('aria-busy', 'false');
  const date = formatDate(battle.acquiredAt);
  setText(byId('sCode'), battle.code);
  byId('sTitle').innerHTML = '这一块，<br>归你了。';
  setText(byId('sArea'), battle.areaKm2);
  setText(byId('sName'), battle.name);
  setText(byId('sOwner'), `${battle.owner.nickname} · ${battle.owner.shortCode || '—'} · ${date} 落印`);
  setText(byId('sStatClosures'), String(battle.revision));
  setText(byId('sStatHeld'), `${battle.heldDays} 天`);
  setText(byId('sStatPerimeter'), battle.perimeterText);
  setText(byId('sGhost'), battle.ghost);
  renderMap(battle);
  renderFormat();
  const query = `id=${encodeURIComponent(battle.id)}&style=signal`;
  backLink.href = `index.html?${query}`;
  backToReport.href = `index.html?${query}`;
}

async function save() {
  if (!state.battle) {
    return;
  }
  setButtonBusy(saveBtn, true, '正在导出…');
  try {
    const result = await exportBattle({
      bridge,
      node: card,
      selector: '#storyCard',
      format: state.format,
      scale: 3
    });
    await bridge.saveImage(result.dataUrl);
    toast('分享图已保存');
    bridge.track('battle_share_save', { format: state.format, territoryId: state.battle.id });
  } catch {
    toast('保存失败，请重试', { tone: 'error' });
  } finally {
    setButtonBusy(saveBtn, false);
  }
}

async function share() {
  if (!state.battle) {
    return;
  }
  setButtonBusy(shareBtn, true, '正在准备…');
  try {
    const result = await exportBattle({
      bridge,
      node: card,
      selector: '#storyCard',
      format: state.format,
      scale: 3
    });
    await bridge.shareImage(
      result.dataUrl,
      `我在${state.battle.name}收了一块 ${state.battle.areaKm2} km² 的地。每一块地，都有出处。`
    );
    bridge.track('battle_share', { format: state.format, territoryId: state.battle.id });
  } catch (error) {
    if (error?.name === 'AbortError') {
      return;
    }
    toast('分享失败，请重试', { tone: 'error' });
  } finally {
    setButtonBusy(shareBtn, false);
  }
}

async function load() {
  card.setAttribute('aria-busy', 'true');
  try {
    const raw = await bridge.getBattle(territoryId);
    state.battle = normalizeBattle(raw);
    render();
  } catch (error) {
    if (isPreviewMode()) {
      const { getMockBattle } = await import('./mock-battle.js');
      state.battle = normalizeBattle(getMockBattle(territoryId));
      render();
      return;
    }
    toast('战报没打开，请返回重试', { tone: 'error' });
  }
}

function bind() {
  for (const chip of document.querySelectorAll('[data-format]')) {
    chip.addEventListener('click', () => {
      state.format = chip.dataset.format;
      renderFormat();
    });
  }
  saveBtn.addEventListener('click', save);
  shareBtn.addEventListener('click', share);
  byId('closeBtn').addEventListener('click', () => {
    if (bridge.isNative) {
      bridge.openNative('back');
    } else {
      history.length > 1 ? history.back() : (location.href = 'index.html');
    }
  });
}

async function boot() {
  bind();
  renderFormat();
  await bridge.ready().catch(() => null);
  await load();
}

boot().catch((error) => {
  const node = document.getElementById('toast');
  if (node) {
    node.textContent = `页面脚本出错：${error?.message || error}`;
    node.dataset.tone = 'error';
    node.classList.add('is-open');
  }
  console.error(error);
});
