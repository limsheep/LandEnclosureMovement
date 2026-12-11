#!/usr/bin/env node
/**
 * 体验测试总入口 / 发布门禁。
 *
 *   node test/run-all.mjs                 # 全部自动化用例（不含真机）
 *   node test/run-all.mjs --gate          # 发布门禁：同上；设 LE_TEST_DEVICE=1 时含真机
 *   node test/run-all.mjs --device        # 额外跑真机 UI 冒烟（DEV-01~03）
 *   node test/run-all.mjs --only=experience,contract
 *
 * 任一子套件失败即返回 1。报告写入 test/.tmp/report-latest.json。
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, SERVER_DIR, TEST_DIR, TMP_DIR } from './lib/paths.mjs';

const argv = new Set(process.argv.slice(2));
const onlyArg = [...argv].find((item) => item.startsWith('--only='));
const only = onlyArg === undefined
  ? null
  : new Set(onlyArg.slice('--only='.length).split(',').map((item) => item.trim()).filter(Boolean));
const onlyValues = onlyArg === undefined
  ? []
  : onlyArg.slice('--only='.length).split(',').map((item) => item.trim()).filter(Boolean);
const withDevice = argv.has('--device')
  || onlyValues.includes('device')
  || (argv.has('--gate') && process.env.LE_TEST_DEVICE === '1');

const nodeMajor = Number(process.versions.node.split('.')[0]);
const nodeMinor = Number(process.versions.node.split('.')[1]);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 7)) {
  console.error(`需要 Node 22.7+（当前 ${process.versions.node}）。`);
  process.exit(1);
}

const SUITES = [
  {
    name: 'server',
    title: '服务端规则与接口',
    cwd: SERVER_DIR,
    args: ['--test', '--test-concurrency=1', 'test/*.test.js']
  },
  {
    name: 'client-logic',
    title: '客户端体验逻辑（Format / Copy / Closure / Geo / Coord / Theme / FeedbackLabels / Version）',
    cwd: ROOT,
    args: ['--experimental-transform-types', '--no-warnings',
      '--test', '--test-concurrency=1', 'test/client-logic/*.test.mjs']
  },
  {
    name: 'experience',
    title: '体验链路（HTTP 端到端）',
    cwd: ROOT,
    args: ['--test', '--test-concurrency=1', 'test/experience/*.test.mjs']
  },
  {
    name: 'contract',
    title: '源码契约（权限 / 导航 / 文案 / 无障碍 / 关键接线）',
    cwd: ROOT,
    args: ['--test', '--test-concurrency=1', 'test/contract/*.test.mjs']
  },
  {
    name: 'visual',
    title: '视觉基线（12 页 × 3 主题 × 2 明暗）',
    cwd: ROOT,
    args: ['test/visual/check.mjs', '--require-all']
  },
  {
    name: 'h5-card',
    title: '战报 H5 卡面单测（底图取景 / 质心对齐 / 模型归一化）',
    cwd: ROOT,
    args: ['--test', 'code/h5/battle-report/test/*.test.mjs']
  },
  {
    name: 'h5-dist',
    title: '战报 H5 三处副本一致（dist 重建 / 开关置灰 / 圈内裁切标记）',
    cwd: ROOT,
    args: ['test/check-battle-dist.mjs']
  },
  {
    name: 'cases',
    title: '用例映射（CASES.md ↔ 测试 ↔ 发布清单）',
    cwd: ROOT,
    args: ['test/tools/check-cases.mjs']
  },
  {
    name: 'device',
    title: '真机 UI 冒烟（DEV-01~05）',
    cwd: ROOT,
    args: ['test/device/ui-smoke.mjs', '--require-device'],
    enabled: withDevice
  }
];

const selected = SUITES.filter((suite) => {
  if (suite.enabled === false) {
    return false;
  }
  return only === null || only.has(suite.name);
});

if (selected.length === 0) {
  console.error('没有匹配的测试套件。可用：' + SUITES.map((item) => item.name).join(', '));
  process.exit(1);
}

if (argv.has('--list')) {
  for (const suite of SUITES) {
    console.log(`${suite.name.padEnd(14)} ${suite.title}${suite.enabled === false ? '（默认跳过）' : ''}`);
  }
  process.exit(0);
}

console.log('圈地运动 · 体验测试门禁');
console.log(`Node ${process.versions.node} · ${selected.length} 个套件\n`);

const report = {
  startedAt: new Date().toISOString(),
  node: process.versions.node,
  suites: []
};
let failed = 0;
let totalPass = 0;
let totalFail = 0;

for (const suite of selected) {
  const started = Date.now();
  process.stdout.write(`▶ ${suite.name} · ${suite.title}\n`);
  const result = spawnSync(process.execPath, suite.args, {
    cwd: suite.cwd,
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
    encoding: 'utf8',
    timeout: 15 * 60 * 1000,
    maxBuffer: 64 * 1024 * 1024
  });
  const durationMs = Date.now() - started;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  let pass = count(output, /# pass (\d+)/g);
  // Node 18/20 的 --test 走 TAP 输出 `# pass`；Node 22+ 默认 spec 报告器输出 `ℹ pass`，
  // 两种都认，避免每个套件都被算成 1 项、把真实用例数藏起来。
  if (pass === 0) {
    pass = count(output, /ℹ pass (\d+)/g);
  }
  const fail = count(output, /# fail (\d+)/g);
  const ok = result.status === 0;
  if (ok && pass === 0) {
    pass = 1; // 非 TAP 套件（用例映射检查）算一项门禁
  }
  if (!ok) {
    failed++;
    totalFail += Math.max(fail, 1);
    console.log('  失败，完整输出：');
    console.log(indent(output));
  } else {
    totalPass += pass;
    const summary = summaryLines(output, pass, fail, durationMs);
    console.log(indent(summary));
  }
  report.suites.push({
    name: suite.name,
    ok,
    exitCode: result.status,
    pass,
    fail,
    durationMs,
    output: output.slice(-20000)
  });
  console.log('');
}

report.finishedAt = new Date().toISOString();
report.passed = totalPass;
report.failed = totalFail;
report.ok = failed === 0;

fs.mkdirSync(TMP_DIR, { recursive: true });
const reportPath = path.join(TMP_DIR, 'report-latest.json');
fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

console.log('────────────────────────────────────────');
console.log(`结果：${failed === 0 ? '全部通过' : `${failed} 个套件失败`}`);
console.log(`自动化断言用例：${totalPass} 通过${totalFail > 0 ? `，${totalFail} 失败` : ''}`);
console.log(`报告：${reportPath}`);
if (failed > 0) {
  process.exit(1);
}
console.log('\n可以发布 / 部署。真机体验项请继续执行 test/cases/RELEASE-CHECKLIST.md。');

function count(text, pattern) {
  let total = 0;
  for (const match of text.matchAll(pattern)) {
    total += Number(match[1]);
  }
  return total;
}

function summaryLines(output, pass, fail, durationMs) {
  const lines = output.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const last = lines.slice(-4).join('\n');
  const headline = pass > 0 || fail > 0
    ? `  ${pass} 通过 / ${fail} 失败 · ${(durationMs / 1000).toFixed(1)}s`
    : `  退出码 0 · ${(durationMs / 1000).toFixed(1)}s`;
  return `${headline}\n${last}`;
}

function indent(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => `  ${line}`)
    .join('\n');
}
