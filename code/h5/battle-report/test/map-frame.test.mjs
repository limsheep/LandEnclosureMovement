import assert from 'node:assert/strict';
import {
  MAP_VIEW, MAP_PHASE, MAP_TIMEOUT_MS, MAP_LOADING_GRACE_MS, MAP_HINT,
  normalizeMapFrame, placeMapImage, polygonArea, isRingUsable, isMapPhotoUsable, resolveMapUi
} from '../src/battle-map.js';
import { normalizeBattle, ringToSvg } from '../src/battle-model.js';
import { getMockBattle } from '../src/mock-battle.js';

const { width: VIEW_W, height: VIEW_H } = MAP_VIEW;

function bboxOf(points) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys)
  };
}

// 1. 收字段：坏点丢掉，点数不足 3 当没有轮廓；宽高非法按 0
assert.deepEqual(normalizeMapFrame(null), { points: [], width: 0, height: 0 });
const dirty = normalizeMapFrame({
  points: [[0.1, 0.2], ['x', 0.3], [0.4, 0.5], [0.6, 0.7], [0.8, 0.9]],
  width: -1,
  height: '780'
});
assert.equal(dirty.points.length, 4, '只保留有限数点');
assert.equal(dirty.width, 0, '负宽按缺失处理');
assert.equal(dirty.height, 780);
assert.equal(normalizeMapFrame({ points: [[0, 0], [1, 1]] }).points.length, 0, '少于 3 点没有 bbox');

// 2. 有 url + points：截图里轮廓 bbox 钉到卡面轮廓 bbox，保持横纵比，溢出的交给裁切
const ringPts = [[110, 41], [210, 41], [210, 101], [110, 101]];
const portrait = {
  points: [[0.3, 0.4], [0.7, 0.4], [0.7, 0.8], [0.3, 0.8]],
  width: 360,
  height: 780
};
const placed = placeMapImage(portrait, ringPts, MAP_VIEW);
assert.ok(Math.abs(placed.width / placed.height - 360 / 780) < 1e-9, '横纵比跟截图一致，不拉伸');
const shotBox = {
  minX: placed.x + 0.3 * placed.width,
  maxX: placed.x + 0.7 * placed.width,
  minY: placed.y + 0.4 * placed.height,
  maxY: placed.y + 0.8 * placed.height
};
assert.ok(shotBox.minX <= 110 + 1e-6 && shotBox.maxX >= 210 - 1e-6, '横向盖住轮廓 bbox');
assert.ok(shotBox.minY <= 41 + 1e-6 && shotBox.maxY >= 101 - 1e-6, '纵向盖住轮廓 bbox');
assert.ok(Math.abs((shotBox.minX + shotBox.maxX) / 2 - 160) < 1e-6, 'bbox 中心对齐 x');
assert.ok(Math.abs((shotBox.minY + shotBox.maxY) / 2 - 71) < 1e-6, 'bbox 中心对齐 y');

// 3. 有 points 没有宽高：直接按轮廓 bbox 拉伸（兜底），bbox 仍然严丝合缝
const stretched = placeMapImage({ points: portrait.points }, ringPts, MAP_VIEW);
assert.ok(Math.abs(stretched.width - 250) < 1e-6 && Math.abs(stretched.height - 150) < 1e-6);
assert.ok(Math.abs(stretched.x + 0.3 * stretched.width - 110) < 1e-6);
assert.ok(Math.abs(stretched.y + 0.4 * stretched.height - 41) < 1e-6);

// 4. 有 url 没有 points：按横纵比 cover 整块卡面并居中（老数据/老容器降级）
const covered = placeMapImage({ width: 360, height: 780 }, [], MAP_VIEW);
assert.ok(Math.abs(covered.width - VIEW_W) < 1e-6, '宽度铺满');
assert.ok(covered.height > VIEW_H, '高度溢出，等裁切');
assert.ok(Math.abs(covered.x) < 1e-6, '左右不偏');
assert.ok(Math.abs((covered.y + covered.height / 2) - VIEW_H / 2) < 1e-6, '上下居中');

// 5. 什么都没有：铺满画布，保证不出现负尺寸
const filled = placeMapImage(null, [], MAP_VIEW);
assert.deepEqual(filled, { x: 0, y: 0, width: VIEW_W, height: VIEW_H });

// 6. 真数据：mock 领地 + 一张 390×844 的竖屏截图（原生送的 points 正好是整张截图 0..1），
//    取景必须有限、覆盖轮廓 bbox、且 bbox 中心对齐。
//    now 由 mock 的 acquiredAt 推导，不绑定某个固定日期（mock 的 acquiredAt 是相对今天生成的）。
const mockBattle = getMockBattle('T-0042-7A');
const battle = normalizeBattle(mockBattle, new Date(Date.parse(mockBattle.acquiredAt) + 3_600_000));
const drawn = ringToSvg(battle.ring, VIEW_W, VIEW_H, 18);
const ringBox = bboxOf(drawn.points);
const real = placeMapImage({
  points: [[0, 0], [1, 0], [1, 1], [0, 1]],
  width: 390,
  height: 844
}, drawn.points, MAP_VIEW);
for (const key of ['x', 'y', 'width', 'height']) {
  assert.ok(Number.isFinite(real[key]), `${key} 必须是有限数`);
}
assert.ok(real.width > 0 && real.height > 0, '尺寸为正');
assert.ok(Math.abs(real.width / real.height - 390 / 844) < 1e-9, '真实截图横纵比不变');
assert.ok(real.x <= ringBox.minX + 1e-6 && real.x + real.width >= ringBox.maxX - 1e-6, '真实轮廓横向覆盖');
assert.ok(real.y <= ringBox.minY + 1e-6 && real.y + real.height >= ringBox.maxY - 1e-6, '真实轮廓纵向覆盖');
assert.ok(Math.abs((real.x + real.width / 2) - (ringBox.minX + ringBox.maxX) / 2) < 1e-6, '横向 bbox 中心对齐');
assert.ok(Math.abs((real.y + real.height / 2) - (ringBox.minY + ringBox.maxY) / 2) < 1e-6, '纵向 bbox 中心对齐');

// 7. 开关可用性：地址非空 **且** 轮廓有效，三者缺一都算无效（t17）
//    a) dataUrl 为空串：即使轮廓正常，也不该点亮开关。
assert.equal(isMapPhotoUsable('', ringPts), false, '空 dataUrl 不可用');
assert.equal(isMapPhotoUsable('   ', ringPts), false, '纯空白 dataUrl 不可用');
//    b) points（卡面轮廓点）为空数组：url 有也不能点亮，否则裁切路径为空、底图会被拉满。
assert.equal(isMapPhotoUsable('data:image/png;base64,AAAA', []), false, '空轮廓点不可用');
assert.equal(isRingUsable([]), false);
//    c) ring 点共线（面积为 0）：几何退化，同样不可用。
const collinear = [[0, 0], [10, 10], [20, 20], [30, 30]];
assert.equal(polygonArea(collinear), 0, '共线多边形面积为 0');
assert.equal(isRingUsable(collinear), false, '共线轮廓不可用');
assert.equal(isMapPhotoUsable('data:image/png;base64,AAAA', collinear), false, '共线轮廓不点亮开关');
//    d) url + 有效轮廓：可用（正常路径）。
assert.ok(polygonArea(ringPts) > 0);
assert.equal(isMapPhotoUsable('data:image/png;base64,AAAA', ringPts), true, '有底图 + 有效轮廓可用');

// 8. 首帧三态：loading / ready / failed（t19）
//    进页面时 getMap 还没回来，开关必须 disabled=true、显示加载态；ready 之后才允许点，
//    且 aria-checked 严格跟 showMap（用户手动关过就保持关，不被自动打开）。
const URL_OK = 'data:image/png;base64,AAAA';
const loading = resolveMapUi({ phase: MAP_PHASE.loading, url: '', points: ringPts, showMap: true });
assert.equal(loading.disabled, true, 'loading 时开关必须置灰');
assert.equal(loading.showLoading, true, 'loading 时圈内要有加载态');
assert.equal(loading.showImage, false, 'loading 时不画底图');
assert.equal(loading.checked, false, 'loading 时 aria-checked 不能是 true');
assert.equal(loading.hint, MAP_HINT.loading, 'loading 提示「正在读取底图…」');
assert.equal(MAP_TIMEOUT_MS, 8000, '超时门限 8s');
assert.equal(MAP_LOADING_GRACE_MS, 300, '缓存命中时首帧不闪骨架（300ms 静默窗口）');

const idle = resolveMapUi({ phase: MAP_PHASE.idle, url: URL_OK, points: ringPts, showMap: true });
assert.equal(idle.disabled, true, 'idle（战报未就绪）也必须置灰');

const readyOn = resolveMapUi({ phase: MAP_PHASE.ready, url: URL_OK, points: ringPts, showMap: true });
assert.equal(readyOn.disabled, false, 'ready 后开关可点');
assert.equal(readyOn.checked, true, 'ready + showMap=true → 打开');
assert.equal(readyOn.showImage, true);
assert.equal(readyOn.showLoading, false, 'ready 后加载态消失');
assert.equal(readyOn.hint, '');

const readyOff = resolveMapUi({ phase: MAP_PHASE.ready, url: URL_OK, points: ringPts, showMap: false });
assert.equal(readyOff.disabled, false, '用户关掉后仍可再点开');
assert.equal(readyOff.checked, false, 'ready 不强制打开：checked 跟 showMap');
assert.equal(readyOff.showImage, false);

const failed = resolveMapUi({ phase: MAP_PHASE.failed, url: '', points: ringPts, showMap: true });
assert.equal(failed.disabled, true, 'failed 时开关置灰');
assert.equal(failed.hint, MAP_HINT.failed, 'failed 提示「这块地暂时取不到底图」');
assert.equal(failed.retryable, true, 'failed 允许重试一次');
assert.equal(failed.showLoading, false);

const readyNoRing = resolveMapUi({ phase: MAP_PHASE.ready, url: URL_OK, points: [], showMap: true });
assert.equal(readyNoRing.disabled, true, '没有轮廓时不可用');
assert.equal(readyNoRing.hint, MAP_HINT.noRing);

console.log('battle-map: 8 groups passed');
