/**
 * 一点点 UI 工具：不引框架，保持一个 H5 包可以塞进任意容器。
 */

export function byId(id, root = document) {
  const node = root.getElementById?.(id) ?? root.querySelector(`#${id}`);
  if (!node) {
    throw new Error(`UI_NODE_MISSING: #${id}`);
  }
  return node;
}

export function setText(node, value) {
  if (node) {
    node.textContent = value ?? '';
  }
}

export function setHidden(node, hidden) {
  if (node) {
    node.hidden = Boolean(hidden);
  }
}

let toastTimer = 0;

export function toast(message, { tone = 'info', duration = 2600 } = {}) {
  const node = document.getElementById('toast');
  if (!node) {
    return;
  }
  clearTimeout(toastTimer);
  node.textContent = message;
  node.dataset.tone = tone;
  node.classList.add('is-open');
  toastTimer = window.setTimeout(() => {
    node.classList.remove('is-open');
  }, duration);
}

export function setButtonBusy(button, busy, busyLabel = '处理中…') {
  if (!button) {
    return;
  }
  if (busy) {
    button.dataset.idleLabel = button.textContent;
    button.textContent = busyLabel;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  } else {
    if (button.dataset.idleLabel) {
      button.textContent = button.dataset.idleLabel;
      delete button.dataset.idleLabel;
    }
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}

export function formatClock(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function isPreviewMode() {
  return location.protocol === 'file:' || new URLSearchParams(location.search).has('mock');
}
