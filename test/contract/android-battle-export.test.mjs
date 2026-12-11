import test from 'node:test';
import assert from 'node:assert/strict';
import { readAndroid } from '../lib/source.mjs';

/**
 * 安卓战报导出规格：PRD BATTLE-H5PRO 要求 3:4 卡面导出精确 1080×1440。
 *
 * 真机上 H5 给的卡面 rect 乘 density 后是 1100×1470 左右（t5 实测），
 * 只裁不缩会导出错误尺寸。这里钉住：
 * 1. 导出尺寸是 1080×1440 常量；
 * 2. capturePage 先裁卡面再 BattleExport.normalize，绝不直接压原尺寸 crop；
 * 3. 归一化在「已合成的卡面位图」上做一次 src→dst 缩放，底图/轮廓共用同一矩阵，不会错位；
 * 4. 保存到相册与系统分享共用同一份 dataUrl，两条路径尺寸一致。
 */

const SCREEN = 'app/src/main/kotlin/com/landenclosure/app/ui/screens/BattleReportScreen.kt';
const EXPORT = 'app/src/main/kotlin/com/landenclosure/app/ui/screens/BattleExport.kt';

test('AND-EXP-01 导出尺寸常量是 1080×1440', () => {
  const exportSource = readAndroid(EXPORT);
  assert.ok(exportSource.includes('const val WIDTH = 1080'), '导出宽必须是 1080');
  assert.ok(exportSource.includes('const val HEIGHT = 1440'), '导出高必须是 1440');
  assert.ok(exportSource.includes('object BattleExport'), '归一化必须是可被契约测试钉住的常量对象');
});

test('AND-EXP-02 capturePage 裁出卡面后必须归一到 1080×1440，不直接压原尺寸', () => {
  const screen = readAndroid(SCREEN);
  assert.ok(screen.includes('BattleExport.normalize(crop)'), '卡面截图必须过 BattleExport.normalize');
  assert.ok(!/crop\.compress\(Bitmap\.CompressFormat\.PNG/.test(screen), '不能直接压缩未归一的 crop（会导出 1100×1470）');
  assert.ok(/shot\.compress\(Bitmap\.CompressFormat\.PNG, 100, out\)/.test(screen), '归一后的位图仍按 PNG 100 输出');
  assert.ok(screen.includes('data:image/png;base64,'), '桥返回 PNG dataUrl');
});

test('AND-EXP-03 归一化是整体位图一次 src→dst 缩放，底图与轮廓共用同一变换', () => {
  const exportSource = readAndroid(EXPORT);
  assert.ok(/fun normalize\(source: Bitmap, width: Int = WIDTH, height: Int = HEIGHT\): Bitmap/.test(exportSource),
    'normalize 只接收「已合成」的整张卡面位图');
  assert.ok(/canvas\.drawBitmap\(\s*source,\s*Rect\(/.test(exportSource.replace(/\r\n/g, '\n')),
    '必须用一次 drawBitmap(src→dst) 完成裁切+缩放，贴图与轮廓一起缩');
  assert.ok(exportSource.includes('Paint.FILTER_BITMAP_FLAG'), '缩放要开双线性过滤，避免轮廓锯齿/底图糊成块');
  assert.ok(exportSource.includes('Bitmap.createBitmap(width, height'), '输出画幅必须是目标尺寸');
});

test('AND-EXP-04 保存到相册与系统分享两条路径共用 capturePage 的 dataUrl', () => {
  const screen = readAndroid(SCREEN);
  const capture = screen.slice(screen.indexOf('fun capturePage('), screen.indexOf('fun saveImage('));
  assert.ok(capture.includes('BattleExport.normalize('), 'capturePage 是唯一的卡面出图入口');
  assert.ok(/fun saveImage\(dataUrl: String\?\)/.test(screen), '保存到相册接收同一份 dataUrl');
  assert.ok(/fun shareImage\(dataUrl: String\?, text: String\?\)/.test(screen), '系统分享接收同一份 dataUrl');
  const saveBodies = screen.split('private fun saveDataUrl(')[1] ?? '';
  assert.ok(saveBodies.includes('Base64.decode'), '两条路径落盘的是同一份 Base64 数据，不再二次缩放');
});
