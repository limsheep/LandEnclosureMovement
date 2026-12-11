import test from 'node:test';
import assert from 'node:assert/strict';
import { readAndroid } from '../lib/source.mjs';

/**
 * 安卓战报「圈内地图」：给战报 WebView 的 JS 桥补齐真实底图来源。
 *
 * 这里钉住三件事，任何一件退化都会让开关重新变成「能开、圈内纯色」：
 * 1. 桥方法 getMap 不得再恒返回 null，必须走 BattleMapShot 并在失败时降级；
 * 2. 出图契约与鸿蒙一致：{ dataUrl, width, height, points }，points 是 0..1 归一化坐标；
 * 3. 任一瓦片取不到就整体返回 null（不抛异常、不返回半张图），H5 才能回退轮廓并置灰开关。
 */

const SCREEN = 'app/src/main/kotlin/com/landenclosure/app/ui/screens/BattleReportScreen.kt';
const SHOT = 'app/src/main/kotlin/com/landenclosure/app/ui/map/BattleMapShot.kt';
const CANVAS = 'app/src/main/kotlin/com/landenclosure/app/ui/map/MapCanvas.kt';

test('AND-MAP-01 战报桥 getMap 接上真实底图，失败返回 null 而不是抛异常', () => {
  const screen = readAndroid(SCREEN);
  assert.ok(!/fun getMap\(id: String\?\): String\? = null/.test(screen), 'getMap 不能再恒返回 null');
  assert.ok(screen.includes('fun getMap(id: String?)'), 'getMap 仍是 H5 调用的桥方法');
  assert.ok(screen.includes('BattleMapShot.render(territory)'), 'getMap 要渲染领地底图');
  assert.ok(/withTimeoutOrNull\(6_000\)/.test(screen), '出图必须有 6s 上限，不能把 WebView 卡死');
  assert.ok(screen.includes('runBlocking {'), 'JavaBridge 线程允许阻塞等待出图');
  assert.ok(screen.includes('.getOrNull() ?: return null'), '出图异常/超时要降级为 null');
  assert.ok(screen.includes('@JavascriptInterface'), 'getMap 必须对 H5 可见');
});

test('AND-MAP-02 出图契约与鸿蒙一致：dataUrl + 宽高 + 归一化 points', () => {
  const shot = readAndroid(SHOT);
  assert.ok(shot.includes('"dataUrl"') && shot.includes('"points"'), '契约要带 dataUrl 与 points');
  assert.ok(shot.includes('.put("width", WIDTH)') && shot.includes('.put("height", HEIGHT)'), '契约要带出图像素宽高');
  assert.ok(/WIDTH = 720/.test(shot) && /HEIGHT = 320/.test(shot), '画幅是卡面 320×142 的整数倍');
  assert.ok(shot.includes('/ WIDTH') && shot.includes('/ HEIGHT'), 'points 必须是 0..1 归一化坐标（H5 按质心对齐）');
  assert.ok(shot.includes('data:image/png;base64,'), 'dataUrl 用 PNG 直出，与鸿蒙同一前缀');
  assert.ok(shot.includes('Geo.normalizedX') && shot.includes('Geo.normalizedY'), '取瓦片必须用与地图页同一套墨卡托归一化');
  assert.ok(shot.includes('Geo.bboxOf(ring)'), '按领地外接矩形取图');
});

test('AND-MAP-03 任一瓦片失败整体返回 null（降级为轮廓，不阻断保存/分享）', () => {
  const shot = readAndroid(SHOT);
  assert.ok(/missing > 0/.test(shot) && /return@withContext null/.test(shot), '缺瓦片要整体放弃本次出图');
  assert.ok(!shot.includes('throw '), '出图路径不允许抛异常到桥线程');
  assert.ok(shot.includes('Bitmap.CompressFormat.PNG'), '位图必须编码成 dataUrl 才能过 JS 桥');
});

test('AND-MAP-04 瓦片直连下载可取消：getMap 超时后不留下挂起的网络请求', () => {
  const canvas = readAndroid(CANVAS);
  assert.ok(canvas.includes('suspend fun fetchNow('), 'TileStore 要提供可等待的一次性取瓦片');
  assert.ok(canvas.includes('invokeOnCancellation { call.cancel() }'), '协程超时要能取消 OkHttp 请求');
  assert.ok(canvas.includes('suspendCancellableCoroutine'), '下载用可取消协程实现（enqueue 回调）');
  assert.ok(canvas.includes('noteFailure(key)'), '失败要记入重试/降级计数');
});
