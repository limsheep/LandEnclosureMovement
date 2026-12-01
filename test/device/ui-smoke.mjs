#!/usr/bin/env node
/**
 * 真机 UI 冒烟（DEV-01 ~ DEV-03）。
 *
 * 通过 hdc 启动真实安装包，dump 当前界面，断言登录页 / 地图页的关键文案，
 * 并确认进程仍然存活。只做冷启动与读取，不点击、不产生领地数据。
 *
 *   node test/device/ui-smoke.mjs                 # 没有设备时跳过，退出码 0
 *   node test/device/ui-smoke.mjs --require-device # 没有设备视为失败（发布门禁用）
 *   node test/device/ui-smoke.mjs --screenshot    # 额外保存一张截图到 test/.tmp
 *
 * hdc 查找顺序：$HDC_PATH → PATH → DevEco Studio 默认安装目录。
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { TMP_DIR } from '../lib/paths.mjs';

const BUNDLE = 'com.landenclosure.app';
const ABILITY = 'EntryAbility';
const REMOTE_LAYOUT = '/data/local/tmp/land-enclosure-ui-smoke.json';
const WINDOWS_HDC_CANDIDATES = [
  'C:\\Program Files\\Huawei\\DevEco Studio\\sdk\\default\\openharmony\\toolchains\\hdc.exe',
  'C:\\Program Files\\Huawei\\DevEco Studio\\sdk\\default\\hms\\toolchains\\hdc.exe',
  'C:\\Program Files\\Huawei\\DevEco Studio\\sdk\\default\\openharmony\\toolchains\\hdc'
];

const argv = new Set(process.argv.slice(2));
const requireDevice = argv.has('--require-device');
const takeScreenshot = argv.has('--screenshot');

const results = [];
let target = '';

function report(id, status, detail) {
  results.push({ id, status, detail });
  const mark = status === 'PASS' ? 'PASS' : (status === 'SKIP' ? 'SKIP' : 'FAIL');
  console.log(`[${mark}] ${id}${detail ? `  ${detail}` : ''}`);
}

function findHdc() {
  if (process.env.HDC_PATH && fs.existsSync(process.env.HDC_PATH)) {
    return process.env.HDC_PATH;
  }
  const where = spawnSync('where.exe', ['hdc'], { encoding: 'utf8', timeout: 5000 });
  if (!where.error && where.status === 0) {
    const first = where.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
    if (first && fs.existsSync(first)) {
      return first;
    }
  }
  for (const candidate of WINDOWS_HDC_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function hdc(args, { timeout = 20000 } = {}) {
  const result = spawnSync(hdcPath, args, { encoding: 'utf8', timeout });
  return {
    status: result.status,
    stdout: (result.stdout ?? '').trim(),
    stderr: (result.stderr ?? '').trim(),
    error: result.error ?? null
  };
}

function shell(command, options) {
  const args = target.length > 0 ? ['-t', target, 'shell', command] : ['shell', command];
  return hdc(args, options);
}

const hdcPath = findHdc();
if (hdcPath === null) {
  console.log('[SKIP] 未找到 hdc，跳过真机 UI 冒烟（设置 HDC_PATH 后重试）');
  process.exit(requireDevice ? 1 : 0);
}

const targets = hdc(['list', 'targets']);
const devices = targets.stdout
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line.length > 0 && !line.startsWith('[') && !line.toLowerCase().includes('empty'));
if (devices.length === 0) {
  console.log('[SKIP] 没有连接 HarmonyOS 设备，跳过真机 UI 冒烟（DEV-01~03）');
  process.exit(requireDevice ? 1 : 0);
}
target = devices[0];

const installed = shell(`bm dump -n ${BUNDLE}`, { timeout: 15000 });
if (installed.status !== 0 || !installed.stdout.includes(BUNDLE)) {
  console.log(`[SKIP] 设备 ${target} 上没有安装 ${BUNDLE}，跳过真机 UI 冒烟`);
  process.exit(requireDevice ? 1 : 0);
}

fs.mkdirSync(TMP_DIR, { recursive: true });

// 冷启动：先杀进程，再拉起 EntryAbility。
shell(`aa force-stop ${BUNDLE}`);
const started = shell(`aa start -b ${BUNDLE} -a ${ABILITY}`);
if (started.status !== 0 || /error|fail/i.test(started.stdout)) {
  report('DEV-03', 'FAIL', `启动失败：${started.stdout || started.stderr}`);
} else {
  let pid = '';
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && pid.length === 0) {
    pid = shell(`pidof ${BUNDLE}`).stdout;
    if (pid.length === 0) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
  }
  if (pid.length === 0) {
    report('DEV-03', 'FAIL', 'App 进程没有起来');
  } else {
    // 等首屏稳定后再 dump。
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500);
    const dump = shell(`uitest dumpLayout -p ${REMOTE_LAYOUT}`, { timeout: 30000 });
    const local = path.join(TMP_DIR, 'device-ui-layout.json');
    const pull = hdc(['-t', target, 'file', 'recv', REMOTE_LAYOUT, local], { timeout: 30000 });
    const pidAfter = shell(`pidof ${BUNDLE}`).stdout;

    if (dump.status !== 0 || pull.status !== 0 || !fs.existsSync(local)) {
      report('DEV-03', 'FAIL', `布局 dump 失败：${dump.stderr || pull.stderr}`);
    } else if (pidAfter.length === 0) {
      report('DEV-03', 'FAIL', 'dump 后进程已退出（疑似崩溃）');
    } else {
      const texts = collectTexts(JSON.parse(fs.readFileSync(local, 'utf8')));
      report('DEV-03', 'PASS', `进程 ${pidAfter} 存活，界面文本 ${texts.length} 条`);

      const joined = texts.join('\n');
      if (joined.includes('使用华为账号登录')) {
        const loginOk = joined.includes('圈地运动')
          && joined.includes('使用华为账号登录')
          && joined.includes('登录后，你圈出的领地才会记在你名下');
        report('DEV-01', loginOk ? 'PASS' : 'FAIL',
          loginOk ? '冷启动停在登录页' : '登录页关键文案缺失');
        report('DEV-02', 'SKIP', '当前未登录，地图页冒烟需登录后执行');
      } else {
        const mapOk = joined.includes('圈地运动')
          && joined.includes('地图')
          && joined.includes('记录')
          && joined.includes('我的')
          && (joined.includes('跑步领地') || joined.includes('绕完一圈后出现在这里'))
          && (joined.includes('通知') || joined.includes('定位'));
        report('DEV-02', mapOk ? 'PASS' : 'FAIL',
          mapOk ? '已登录冷启动进入地图' : '地图页关键文案缺失');
        report('DEV-01', 'SKIP', '当前已登录，未执行登录页冒烟');
      }

      if (takeScreenshot) {
        const remotePng = '/data/local/tmp/land-enclosure-ui-smoke.png';
        shell(`snapshot_display -f ${remotePng}`);
        const localPng = path.join(TMP_DIR, `device-ui-${Date.now()}.png`);
        hdc(['-t', target, 'file', 'recv', remotePng, localPng]);
        if (fs.existsSync(localPng)) {
          console.log(`  截图：${localPng}`);
        }
      }
    }
  }
}

function collectTexts(node, out = []) {
  if (node === null || typeof node !== 'object') {
    return out;
  }
  if (node.attributes && typeof node.attributes === 'object') {
    for (const key of ['text', 'description', 'hint', 'accessibilityText']) {
      const value = node.attributes[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        out.push(value.trim());
      }
    }
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectTexts(child, out);
    }
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collectTexts(child, out);
    }
  }
  return out;
}

const failed = results.filter((item) => item.status === 'FAIL');
if (failed.length > 0) {
  console.error(`\n真机 UI 冒烟失败 ${failed.length} 项`);
  process.exit(1);
}
console.log('\n真机 UI 冒烟通过（SKIP 表示当前登录态不适用）。');
