/**
 * 2.2 性能快照：冷启动、进程 PSS、HAP 体积。
 *
 *   node test/device/perf-snapshot.mjs [--hap <path>]
 *
 * hdc 查找：$HDC_PATH → PATH → DevEco 默认目录。
 * 输出 test/.tmp/perf-latest.json；没有设备时退出 0，并提示 SKIP。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const BUNDLE = 'com.landenclosure.app';
const TMP = path.join(ROOT, 'test', '.tmp');
const argv = process.argv.slice(2);
const hapArg = argv.indexOf('--hap');
const HAP = hapArg >= 0 ? path.resolve(argv[hapArg + 1]) : null;

const CANDIDATES = [
  process.env.HDC_PATH,
  'C:\\Program Files\\Huawei\\DevEco Studio\\sdk\\default\\openharmony\\toolchains\\hdc.exe',
  'C:\\Program Files\\Huawei\\DevEco Studio\\sdk\\default\\hms\\toolchains\\hdc.exe',
  'D:\\developer\\devecostudio\\install\\sdk\\default\\openharmony\\toolchains\\hdc.exe'
].filter(Boolean);

function findHdc() {
  for (const candidate of CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  const where = spawnSync('where.exe', ['hdc'], { encoding: 'utf8', timeout: 5000 });
  if (where.status === 0) {
    const first = where.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    if (first && fs.existsSync(first)) {
      return first;
    }
  }
  return null;
}

const hdc = findHdc();
if (hdc === null) {
  console.log('[SKIP] 未找到 hdc；设置 HDC_PATH 后重试');
  process.exit(0);
}

const targets = spawnSync(hdc, ['list', 'targets'], { encoding: 'utf8', timeout: 20000 });
const target = (targets.stdout ?? '')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .find((line) => line.length > 0 && !line.toLowerCase().includes('empty'));
if (!target) {
  console.log('[SKIP] 没有连接设备');
  process.exit(0);
}

function shell(command, timeout = 20000) {
  const result = spawnSync(hdc, ['-t', target, 'shell', command], { encoding: 'utf8', timeout });
  return (result.stdout ?? '').trim();
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const hapPath = HAP ?? path.join(ROOT, 'test', '.tmp', 'land-enclosure-2.2.0.hap');
const hapBytes = fs.existsSync(hapPath) ? fs.statSync(hapPath).size : null;

shell(`aa force-stop ${BUNDLE}`);
sleep(500);
const startedAt = Date.now();
let pid = '';
spawnSync(hdc, ['-t', target, 'shell', 'aa', 'start', '-a', 'EntryAbility', '-b', BUNDLE], {
  encoding: 'utf8',
  timeout: 20000
});
while (!pid && Date.now() - startedAt < 8000) {
  sleep(50);
  pid = shell(`pidof ${BUNDLE}`);
}
const coldStartMs = pid ? Date.now() - startedAt : null;
// 等地图首帧与 GC 稳定后再取 PSS；2.5s 时仍在上屏/资源加载峰值。
sleep(8000);

let pssKb = null;
if (pid) {
  const mem = shell(`hidumper --mem ${pid}`, 30000);
  const totals = [...mem.matchAll(/^\s*Total\s+(\d+)/gm)].map((match) => Number(match[1]));
  if (totals.length > 0) {
    pssKb = totals[totals.length - 1];
  }
}

const snapshot = {
  measuredAt: new Date().toISOString(),
  version: JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).version,
  hap: hapPath,
  hapBytes,
  coldStartMs,
  pssKb,
  pssMb: pssKb === null ? null : Math.round((pssKb / 1024) * 10) / 10,
  device: target
};

fs.mkdirSync(TMP, { recursive: true });
fs.writeFileSync(path.join(TMP, 'perf-latest.json'), JSON.stringify(snapshot, null, 2));
console.log(JSON.stringify(snapshot, null, 2));
