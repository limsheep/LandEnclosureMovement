/**
 * 圈内底图的取景：把原生容器给的领地截图贴进卡面 SVG，再由领地轮廓裁切。
 *
 * 坐标契约（两端原生必须一致）：
 * - points：[u, v]，以截图左上角为原点、按截图宽高归一化（0..1），
 *   即和截图像素 (px, py) 的关系是 u = px / width、v = py / height。
 * - width / height：截图像素尺寸，只用来还原横纵比；缺失时按轮廓 bbox 拉伸。
 * - ringPoints：卡面 viewBox 坐标（ringToSvg 的输出），用来把截图 bbox 钉到轮廓 bbox。
 *
 * 取景规则：
 * 1. 有 points：截图里轮廓的 bbox 要对上卡面轮廓的 bbox；按比例取 cover（不变形），
 *    bbox 中心对齐，溢出部分交给轮廓裁切。
 * 2. 没有 points：整张截图按横纵比 cover 卡面，居中，仍然只在轮廓内可见。
 * 3. 连宽高都没有：直接拉伸到目标框（兜底，正常不会走到）。
 */

export const MAP_VIEW = Object.freeze({ width: 320, height: 142 });

const EPSILON = 1e-6;

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** 把原生返回的 map 字段收成 { points, width, height }；点数不足 3 视为没有轮廓。 */
export function normalizeMapFrame(map) {
  const points = [];
  if (Array.isArray(map?.points)) {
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
  const width = finiteNumber(map?.width) ?? 0;
  const height = finiteNumber(map?.height) ?? 0;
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

/** 多边形面积（鞋带公式，取绝对值）。点数不足 3 或退化共线时是 0。 */
export function polygonArea(points) {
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

/** 卡面轮廓是否画得出来：至少 3 个点，且面积不为 0（共线/退化算不可用）。 */
export function isRingUsable(points, minArea = 1e-6) {
  return Array.isArray(points) && points.length >= 3 && polygonArea(points) > minArea;
}

/**
 * 圈内底图开关是否可用：地址非空 **且** 卡面轮廓有效。
 * points 指 ringToSvg 输出的卡面轮廓点；轮廓画不出来时不能只凭 url 把开关点亮
 * （否则裁切路径为空，底图会整块拉满、不落在领地轮廓里）。
 */
export function isMapPhotoUsable(url, points) {
  const href = typeof url === 'string' ? url.trim() : '';
  return href.length > 0 && isRingUsable(points);
}

/**
 * 底图加载阶段。idle：战报还没拿到，开关不可交互；loading：getMap 在途；ready：有结果；
 * failed：超时 / 异常 / 原生明确没给底图，允许用户重试一次。
 */
export const MAP_PHASE = Object.freeze({
  idle: 'idle',
  loading: 'loading',
  ready: 'ready',
  failed: 'failed'
});

/** getMap 的超时门限：安卓同步桥自带上限 6s，H5 再兜 8s，避免一直转圈。 */
export const MAP_TIMEOUT_MS = 8000;

/**
 * 首帧静默窗口：原生给的是缓存图时 getMap 会很快回，这段时间先不闪骨架；
 * 超过窗口还没回（首次拼接、未缓存）才切到 loading 骨架。
 */
export const MAP_LOADING_GRACE_MS = 300;

export const MAP_HINT = Object.freeze({
  loading: '正在读取底图…',
  failed: '这块地暂时取不到底图',
  noRing: '这块地没有轮廓，画不了圈内地图'
});

/**
 * 开关 / 加载态 / 提示的唯一判定口：UI 只按这里的结果渲染。
 * - idle、loading、failed 一律 disabled，绝不提前点亮开关（m01684 的 UX 缺口）。
 * - ready 时 disabled=false，checked 严格跟 showMap 走，不强制打开。
 */
export function resolveMapUi({ phase, url, points, showMap }) {
  const usable = isMapPhotoUsable(url, points);
  if (phase === MAP_PHASE.idle) {
    return { disabled: true, checked: false, showImage: false, showLoading: false, hint: '', retryable: false };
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
  return { disabled: false, checked: show, showImage: show, showLoading: false, hint: '', retryable: false };
}

/**
 * 计算 <image> 的 x / y / width / height（卡面 viewBox 单位）。
 * ringPoints 为空（没有轮廓）时返回覆盖整块卡面的取景。
 */
export function placeMapImage(frame, ringPoints, view = MAP_VIEW, cover = 1) {
  const safeFrame = normalizeMapFrame(frame);
  const ring = Array.isArray(ringPoints) && ringPoints.length >= 3
    ? bounds(ringPoints)
    : { minX: 0, minY: 0, maxX: view.width, maxY: view.height, width: view.width, height: view.height, centerX: view.width / 2, centerY: view.height / 2 };

  if (safeFrame.points.length < 3) {
    return coverBox(view.width, view.height, safeFrame, view.width / 2, view.height / 2);
  }

  const shot = bounds(safeFrame.points);
  // 轮廓 bbox 对应截图 bbox：一个归一化单位要占多少卡面单位。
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
