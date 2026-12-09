/**
 * 浏览器兜底导出：把真实 DOM 通过 SVG foreignObject 画到 canvas。
 *
 * 生产环境不调用它：原生 `capture.export` 对 H5 容器截图并裁切。
 * 这里只用于浏览器预览/自动化验收，避免再写一套 canvas 版卡面。
 */

const STYLE_LINK_SELECTOR = 'link[rel="stylesheet"]';

export async function waitForExportReady(root) {
  if (document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 1200))
    ]);
  }
  const images = [...(root?.querySelectorAll('img') ?? [])];
  const waitImages = Promise.all(images.map((image) => {
    if (image.complete) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      image.addEventListener('load', resolve, { once: true });
      image.addEventListener('error', resolve, { once: true });
    });
  }));
  // 图片加载不能卡死导出；1.2s 后继续截当前状态。
  await Promise.race([
    waitImages,
    new Promise((resolve) => setTimeout(resolve, 1200))
  ]);
}

async function loadStyleText() {
  const links = [...document.querySelectorAll(STYLE_LINK_SELECTOR)];
  const texts = await Promise.all(links.map(async (link) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(link.href, { signal: controller.signal });
      return response.ok ? await response.text() : '';
    } catch {
      return '';
    } finally {
      clearTimeout(timer);
    }
  }));
  return texts.join('\n')
    .replace(/:root/g, '.b-export-root')
    .replace(/@import[^;]+;/g, '');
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
  clone.removeAttribute('id');
  // 保留内部 SVG 的 id（渐变/滤镜引用它们），根节点只导出一次。
  clone.style.width = `${cssWidth}px`;
  clone.style.height = `${cssHeight}px`;
  clone.style.maxWidth = 'none';
  clone.style.margin = '0';
  clone.style.transform = 'none';
  clone.style.animation = 'none';
  clone.style.transition = 'none';

  const wrapper = document.createElement('div');
  wrapper.className = 'b-export-root';
  wrapper.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  wrapper.style.width = `${cssWidth}px`;
  wrapper.style.height = `${cssHeight}px`;
  wrapper.style.overflow = 'hidden';
  wrapper.style.background = background;

  const style = document.createElement('style');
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

export async function nodeToPng(node, {
  cssWidth,
  cssHeight,
  exportWidth,
  exportHeight,
  scale = 3,
  background = '#070a08'
}) {
  if (!node) {
    throw new Error('CAPTURE_NODE_MISSING');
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

  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CAPTURE_SVG_TIMEOUT')), 4000);
      image.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      image.onerror = () => {
        clearTimeout(timer);
        reject(new Error('CAPTURE_SVG_LOAD_FAILED'));
      };
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = exportWidth;
    canvas.height = exportHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('CAPTURE_CANVAS_UNAVAILABLE');
    }
    context.fillStyle = background;
    context.fillRect(0, 0, exportWidth, exportHeight);
    context.drawImage(image, 0, 0, exportWidth, exportHeight);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
