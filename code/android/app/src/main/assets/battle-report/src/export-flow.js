/**
 * 导出时序：等字体/图片 → 冻结动效 → Bridge 截图 → 失败重试 2 次。
 * H5 只负责给 selector/rect/尺寸；真正的像素由原生容器截。
 */

import { waitForExportReady } from './capture.js';

export const FORMATS = {
  '3:4': {
    cssWidth: 360,
    cssHeight: 480,
    width: 1080,
    height: 1440,
    label: '3:4'
  },
  '9:16': {
    cssWidth: 360,
    cssHeight: 640,
    width: 1080,
    height: 1920,
    label: '9:16'
  },
  '1:1': {
    cssWidth: 360,
    cssHeight: 360,
    width: 1080,
    height: 1080,
    label: '1:1'
  }
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function exportBattle({
  bridge,
  node,
  selector,
  format = '3:4',
  scale = 3,
  background = '#070a08',
  fallbackLines = []
}) {
  const spec = FORMATS[format];
  if (!spec) {
    throw Object.assign(new Error(`不支持导出比例：${format}`), { code: 'EXPORT_FORMAT_UNSUPPORTED' });
  }
  if (!node) {
    throw Object.assign(new Error('缺少卡面节点'), { code: 'EXPORT_NODE_MISSING' });
  }

  try { node.scrollIntoView({ block: 'start' }); } catch {}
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
  // 纯色降级卡面用的文字（容器没有 capturePage 时 bridge 会用它画出可保存的一张图）。
  options.fallbackLines = fallbackLines;

  // 2.5 起战报在 Web 容器内直接生成图片；原生桥只负责保存/分享。
  options.node = node;

  node.classList.add('is-exporting');
  let lastError;
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await waitForExportReady(node);
        // 让冻结动效先落一帧，避免截到扫描线中间态
        await delay(32);
        const result = await bridge.export(options);
        if (!result?.dataUrl) {
          throw Object.assign(new Error('导出结果为空'), { code: 'EXPORT_EMPTY' });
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
    node.classList.remove('is-exporting');
  }
}
