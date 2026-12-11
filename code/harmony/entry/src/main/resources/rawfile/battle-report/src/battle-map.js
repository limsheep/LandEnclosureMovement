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
