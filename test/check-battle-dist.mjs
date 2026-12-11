#!/usr/bin/env node
/**
 * 战报 H5 三处副本一致性门禁。
 *
 *   node test/check-battle-dist.mjs
 *
 * 战报 H5 同时存在于三棵树：`code/h5/battle-report/`（源）、鸿蒙 rawfile、安卓 assets。
 * 任何一端直接改副本都会造成「一端修好、另一端还是旧逻辑」的历史问题（圈内地图开关就是
 * 这么失效的：dist 里还是 `disabled = false` 的旧分支）。这里强制：
 *   1. runtime 文件三处逐字节一致；
 *   2. dist 已按 src 重建（dist 修改时间不早于 src）；
 *   3. dist 里确实带了本轮修复的标记；
 *   4. 旧的地图实现（bMapPhoto / background-image 方案）不再回流。
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, RESOURCES_DIR, ANDROID_DIR } from './lib/paths.mjs';

const TREES = [
  { name: 'h5', dir: path.join(ROOT, 'code/h5/battle-report') },
  { name: 'harmony', dir: path.join(RESOURCES_DIR, 'rawfile/battle-report') },
  { name: 'android', dir: path.join(ANDROID_DIR, 'app/src/main/assets/battle-report') }
];

const RUNTIME_FILES = [
  'index.html',
  'src/report.js',
  'src/bridge.js',
  'src/battle-map.js',
  'src/export-flow.js',
  'src/capture.js',
  'src/share.js',
  'src/battle-model.js',
  'src/ui.js',
  'styles/app.css',
  'styles/battle.css',
  'dist/report.js',
  'dist/share.js'
];

const SRC_FILES = RUNTIME_FILES.filter((file) => file.startsWith('src/') || file.startsWith('styles/'));

const DIST_MARKERS = [
  ['isMapPhotoUsable', '无底图或无轮廓时开关必须置灰（可用性 = url + 轮廓，不能只看 url）'],
  ['terrClip', '底图必须走领地形裁切（clipPath）'],
  ['capturePage(JSON.stringify', '保存/分享必须把 3:4 rect 交给原生裁切'],
  ['bMapImg', '卡面底层必须存在 <image> 底图节点'],
  ['battle_bridge_probe', '保存失败必须能定位到桥注入了什么'],
  ['battle_save_error', '保存/分享失败必须上报 code/message/stack'],
  ['fallback-solid', '容器没有 capturePage 时必须走纯色卡面降级'],
  ['solidCardPng', '纯色降级卡面的绘制实现必须在 dist 里']
];

const FORBIDDEN_IN_DIST = [
  ['bMapPhoto', '旧的地图 background-image 节点已删除，dist 里不应回流'],
  ['b-map__photo', '旧的地图底图 CSS 已删除，dist 里不应回流']
];

const problems = [];
const stats = [];

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

for (const file of RUNTIME_FILES) {
  const entry = { file, hashes: {} };
  for (const tree of TREES) {
    const absolute = path.join(tree.dir, file);
    if (!fs.existsSync(absolute)) {
      problems.push(`缺少文件：${tree.name}/${file}`);
      continue;
    }
    entry.hashes[tree.name] = sha256(absolute);
  }
  const values = Object.values(entry.hashes);
  if (values.length === TREES.length && new Set(values).size !== 1) {
    problems.push(`${file} 三处不一致：${values.map((hash, index) => `${TREES[index].name}=${hash.slice(0, 8)}`).join(' ')}`);
  }
  stats.push(entry);
}

// dist 不能比 src 旧：否则说明只改了 src 没重建 bundle（两端跑的还是旧逻辑）。
const h5Dir = TREES[0].dir;
const distPath = path.join(h5Dir, 'dist/report.js');
if (fs.existsSync(distPath)) {
  const distTime = fs.statSync(distPath).mtimeMs;
  const staleSrcs = SRC_FILES
    .map((file) => ({ file, time: fs.statSync(path.join(h5Dir, file)).mtimeMs }))
    .filter((item) => item.time > distTime + 1000);
  if (staleSrcs.length > 0) {
    problems.push(`dist/report.js 早于源码，需要重建：${staleSrcs.map((item) => item.file).join(', ')}`);
  }
}

const dist = fs.existsSync(distPath) ? fs.readFileSync(distPath, 'utf8') : '';
for (const [marker, why] of DIST_MARKERS) {
  if (!dist.includes(marker)) {
    problems.push(`dist/report.js 缺少标记 ${JSON.stringify(marker)}：${why}`);
  }
}
for (const [marker, why] of FORBIDDEN_IN_DIST) {
  if (dist.includes(marker)) {
    problems.push(`dist/report.js 仍含 ${JSON.stringify(marker)}：${why}`);
  }
}

if (problems.length > 0) {
  console.error('✗ 战报 H5 三处副本不一致：');
  for (const item of problems) {
    console.error(`  - ${item}`);
  }
  process.exit(1);
}

const sample = stats.find((item) => item.file === 'dist/report.js');
const distHash = sample ? sample.hashes.h5 : '';
console.log(`✓ 战报 H5 三处副本一致（${RUNTIME_FILES.length} 个文件）`);
console.log(`  dist/report.js sha256=${distHash}`);
console.log(`  标记检查通过：${DIST_MARKERS.map(([marker]) => marker).join(' / ')}`);
