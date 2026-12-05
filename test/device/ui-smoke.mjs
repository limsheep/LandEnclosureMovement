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
      const layout = JSON.parse(fs.readFileSync(local, 'utf8'));
      const texts = collectTexts(layout);
      report('DEV-03', 'PASS', `进程 ${pidAfter} 存活，界面文本 ${texts.length} 条`);

      const joined = texts.join('\n');
      if (joined.includes('使用华为账号登录')) {
        const loginOk = joined.includes('圈地运动')
          && joined.includes('使用华为账号登录')
          && joined.includes('登录后，你圈出的领地才会记在你名下');
        report('DEV-01', loginOk ? 'PASS' : 'FAIL',
          loginOk ? '冷启动停在登录页' : '登录页关键文案缺失');
        report('DEV-02', 'SKIP', '当前未登录，地图页冒烟需登录后执行');
        report('DEV-04', 'SKIP', '当前未登录，无法进入「我的」');
        report('DEV-05', 'SKIP', '当前未登录，无法进入反馈页');
      } else {
        const mapOk = joined.includes('圈地运动')
          && joined.includes('地图')
          && joined.includes('记录')
          && joined.includes('我的')
          && (joined.includes('跑步领地') || joined.includes('绕完一圈后出现在这里'))
          && (joined.includes('通知') || joined.includes('定位'));
        const legendOk = joined.includes('我的')
          && joined.includes('他人')
          && joined.includes('待确认')
          && /\b\d+(\.\d+)?\s?(m|km)\b/.test(joined);
        report('DEV-02', mapOk && legendOk ? 'PASS' : 'FAIL',
          mapOk && legendOk
            ? '已登录冷启动进入地图（含 2.0 图例/比例尺）'
            : `地图页关键文案缺失${legendOk ? '' : '（图例/比例尺）'}`);
        report('DEV-01', 'SKIP', '当前已登录，未执行登录页冒烟');
        checkMineAndFeedback(layout);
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
      shell(`aa force-stop ${BUNDLE}`);
    }
  }
}

/** 从当前布局点「我的」→「问题与建议」，验证 2.0 新入口与版本号。 */
function checkMineAndFeedback(layout) {
  const mine = findNode(layout, '我的', { lowest: true });
  if (mine === null) {
    report('DEV-04', 'FAIL', '找不到底部「我的」Tab');
    report('DEV-05', 'FAIL', '没有进入「我的」，无法打开反馈页');
    return;
  }
  tap(mine);
  let mineLayout = dumpLayout();
  if (mineLayout === null) {
    report('DEV-04', 'FAIL', '点击「我的」后布局 dump 失败');
    report('DEV-05', 'FAIL', '没有进入「我的」，无法打开反馈页');
    return;
  }
  // 内容超过一屏：底部的版本号与反馈入口要滑动后才出现。
  for (let attempt = 0; attempt < 3; attempt++) {
    if (collectTexts(mineLayout).join('\n').includes('问题与建议')) {
      break;
    }
    swipeUp(mineLayout);
    const scrolled = dumpLayout();
    if (scrolled === null) {
      break;
    }
    mineLayout = scrolled;
  }
  const mineText = collectTexts(mineLayout).join('\n');
  const versionOk = /圈地运动\s+\d+\.\d+\.\d+\s+\(\d+\)/.test(mineText);
  const entryOk = mineText.includes('问题与建议');
  report('DEV-04', versionOk && entryOk ? 'PASS' : 'FAIL',
    versionOk && entryOk
      ? '「我的」显示版本号与反馈入口'
      : `「我的」缺少${versionOk ? '' : '版本号'}${entryOk ? '' : '反馈入口'}`);

  const feedback = findNode(mineLayout, '问题与建议', { lowest: true });
  if (feedback === null) {
    report('DEV-05', 'FAIL', '找不到「问题与建议」入口');
    return;
  }
  tap(feedback);
  let feedbackLayout = dumpLayout();
  if (feedbackLayout === null) {
    report('DEV-05', 'FAIL', '打开反馈页后布局 dump 失败');
    return;
  }
  // 反馈表单也超过一屏：提交按钮在底部，滑下去才在布局里。
  for (let attempt = 0; attempt < 4; attempt++) {
    if (collectTexts(feedbackLayout).join('\n').includes('提交反馈')) {
      break;
    }
    swipeUp(feedbackLayout);
    const scrolled = dumpLayout();
    if (scrolled === null) {
      break;
    }
    feedbackLayout = scrolled;
  }
  const feedbackText = collectTexts(feedbackLayout).join('\n');
  const ok = feedbackText.includes('提交反馈')
    && feedbackText.includes('我的反馈')
    && feedbackText.includes('附带最近应用日志');
  report('DEV-05', ok ? 'PASS' : 'FAIL',
    ok ? '反馈页可打开且关键控件完整' : '反馈页关键文案缺失');
}

function dumpLayout() {
  const dump = shell(`uitest dumpLayout -p ${REMOTE_LAYOUT}`, { timeout: 30000 });
  if (dump.status !== 0) {
    return null;
  }
  const local = path.join(TMP_DIR, 'device-ui-layout.json');
  const pull = hdc(['-t', target, 'file', 'recv', REMOTE_LAYOUT, local], { timeout: 30000 });
  if (pull.status !== 0 || !fs.existsSync(local)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(local, 'utf8'));
}

function parseBounds(value) {
  const match = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(value ?? '');
  if (match === null) {
    return null;
  }
  const [, x1, y1, x2, y2] = match.map(Number);
  return { x1, y1, x2, y2 };
}

function findNode(layout, label, { lowest = false } = {}) {
  const nodes = [];
  collectNodes(layout, nodes);
  const matches = nodes.filter((node) => {
    const attributes = node.attributes ?? {};
    return ['text', 'description', 'hint'].some(
      (key) => typeof attributes[key] === 'string' && attributes[key].trim() === label
    );
  });
  if (matches.length === 0) {
    return null;
  }
  return lowest
    ? matches.reduce((best, node) => (node.bounds.y1 > best.bounds.y1 ? node : best))
    : matches[0];
}

function tap(node) {
  const { bounds } = node;
  const x = Math.round((bounds.x1 + bounds.x2) / 2);
  const y = Math.round((bounds.y1 + bounds.y2) / 2);
  shell(`uitest uiInput click ${x} ${y}`);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1200);
}

/** 当前页面往上滑一屏：「我的」底部的版本号与反馈入口默认在折叠线以下。 */
function swipeUp(layout) {
  const nodes = [];
  collectNodes(layout, nodes);
  let width = 1260;
  let height = 2720;
  for (const node of nodes) {
    width = Math.max(width, node.bounds.x2);
    height = Math.max(height, node.bounds.y2);
  }
  const x = Math.round(width / 2);
  shell(`uitest uiInput swipe ${x} ${Math.round(height * 0.72)} ` +
    `${x} ${Math.round(height * 0.3)} 800`, { timeout: 20000 });
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 900);
}
function collectNodes(node, out = []) {
  if (node === null || typeof node !== 'object') {
    return out;
  }
  if (node.attributes && typeof node.attributes === 'object') {
    const bounds = parseBounds(node.attributes.bounds);
    if (bounds !== null) {
      out.push({ attributes: node.attributes, bounds });
    }
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectNodes(child, out);
    }
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collectNodes(child, out);
    }
  }
  return out;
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
