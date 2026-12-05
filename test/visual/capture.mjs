import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { matrix } from './matrix.mjs';

/**
 * 抓一张视觉基线。先用 capture --list 看 72 个名字。
 *
 * 用法：
 *   node test/visual/capture.mjs --list
 *   node test/visual/capture.mjs --name map-liquid_glass-light [--out dir]
 *
 * 前提：设备已装当前包，并已人工导航到对应页面/主题/明暗。
 * 这是刻意的：基线验收要的是真实页面状态，不用测试壳伪造。
 */
const HDC = process.env.HDC ||
  'D:\\developer\\devecostudio\\install\\sdk\\default\\openharmony\\toolchains\\hdc.exe';

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const list = process.argv.includes('--list');
if (list) {
  for (const entry of matrix()) {
    console.log(entry.name);
  }
  process.exit(0);
}

const requested = arg('name');
if (!requested) {
  console.error('缺少 --name；先运行 node test/visual/capture.mjs --list');
  process.exit(2);
}
const name = requested.endsWith('.jpg') ? requested : `${requested.replace(/\.(png|jpeg)$/, '')}.jpg`;

const entry = matrix().find((item) => item.name === name);
if (!entry) {
  console.error(`不在 72 矩阵内：${name}`);
  process.exit(2);
}

const outDir = resolve(arg('out', 'test/visual/baselines'));
mkdirSync(outDir, { recursive: true });
// snapshot_display 只接受 .jpeg 后缀，本地再落成 .jpg 便于比对。
const deviceFile = `/data/local/tmp/${name.replace(/\.jpg$/, '.jpeg')}`;
const localFile = resolve(outDir, name);

if (!existsSync(HDC)) {
  console.error(`找不到 hdc：${HDC}`);
  process.exit(2);
}

function run(args) {
  const result = spawnSync(HDC, args, { encoding: 'utf8' });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  if (result.status !== 0 || /\[Fail\]|error:/i.test(output)) {
    console.error(`hdc ${args.join(' ')} 失败：${output}`);
    process.exit(1);
  }
  return result.stdout;
}

run(['shell', 'snapshot_display', '-f', deviceFile]);
run(['file', 'recv', deviceFile, localFile]);
console.log(`已抓取 ${entry.label} · ${entry.theme} · ${entry.mode} → ${localFile}`);
