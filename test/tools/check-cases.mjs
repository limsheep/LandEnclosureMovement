#!/usr/bin/env node
/**
 * 用例映射检查：CASES.md ↔ 测试代码 ↔ 发布清单。
 *
 * 规则：
 * 1. CASES.md 里的每个 CL-* / EXP-* / DEV-* 必须在某个测试里出现；
 * 2. 测试里的每个 ID 必须在 CASES.md 里登记；
 * 3. 每个 MAN-* 必须出现在 RELEASE-CHECKLIST.md；
 * 4. 不允许重复 ID、不允许测试里出现未登记的 ID；
 * 5. 自动化用例数不低于 140，防止大规模删用例后门禁仍然“通过”。
 */

import fs from 'node:fs';
import path from 'node:path';
import { CASES_FILE, CHECKLIST_FILE, TEST_DIR } from '../lib/paths.mjs';

const ID_PATTERN =
  /\b((?:(?:CL|EXP)-[A-Z0-9]+-\d{2})|(?:(?:DEV|MAN)-\d{2}))\b/g;
const RANGE_PATTERN = /\b((?:CL|EXP)-[A-Z0-9]+-)(\d{2})~(\d{2})\b/g;
const TEST_PATTERN = /test\(\s*['"`]((?:CL|EXP)-[A-Z0-9]+-\d{2})/g;

function read(file) {
  return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

/** 展开 `CL-COPY-08~10` 这种区间写法。 */
function expandRanges(text) {
  let expanded = text;
  for (const match of text.matchAll(RANGE_PATTERN)) {
    const [, prefix, fromText, toText] = match;
    const from = Number(fromText);
    const to = Number(toText);
    if (from > to || to - from > 40) {
      throw new Error(`用例区间不合法：${match[0]}`);
    }
    const ids = [];
    for (let index = from; index <= to; index++) {
      ids.push(`${prefix}${String(index).padStart(2, '0')}`);
    }
    expanded += `\n${ids.join(' ')}\n`;
  }
  return expanded;
}

function idsIn(text) {
  return new Set([...expandRanges(text).matchAll(ID_PATTERN)].map((match) => match[1]));
}

function listFiles(dir, filter) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.tmp' || entry.name === 'cases' || entry.name === 'tools') {
        continue;
      }
      out.push(...listFiles(full, filter));
    } else if (filter(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const problems = [];
const casesText = read(CASES_FILE);
const checklistText = read(CHECKLIST_FILE);
const casesIds = idsIn(casesText);
const checklistIds = idsIn(checklistText);

const automatedInCases = new Set();
const manualInCases = new Set();
for (const id of casesIds) {
  if (id.startsWith('MAN-')) {
    manualInCases.add(id);
  } else {
    automatedInCases.add(id);
  }
}

const referenced = new Map();
const testFiles = listFiles(TEST_DIR, (name) => name.endsWith('.test.mjs') || name.endsWith('ui-smoke.mjs'));
for (const file of testFiles) {
  const text = read(file);
  const relative = path.relative(TEST_DIR, file).replace(/\\/g, '/');
  for (const match of text.matchAll(TEST_PATTERN)) {
    addReference(match[1], relative);
  }
  if (relative.startsWith('device/')) {
    for (const match of text.matchAll(/\bDEV-\d{2}\b/g)) {
      addReference(match[0], relative);
    }
  }
}

function addReference(id, file) {
  const list = referenced.get(id) ?? [];
  if (!list.includes(file)) {
    list.push(file);
  }
  referenced.set(id, list);
}

for (const [id, files] of referenced) {
  if (files.length > 1) {
    problems.push(`用例 ID 重复：${id}（${files.join(', ')}）`);
  }
}

for (const id of automatedInCases) {
  if (!referenced.has(id)) {
    problems.push(`CASES.md 登记了 ${id}，但测试里找不到`);
  }
}
for (const id of referenced.keys()) {
  if (!automatedInCases.has(id)) {
    problems.push(`测试里出现未登记的用例 ${id}`);
  }
}
for (const id of manualInCases) {
  if (!checklistIds.has(id)) {
    problems.push(`人工用例 ${id} 没有出现在 RELEASE-CHECKLIST.md`);
  }
}
for (const id of checklistIds) {
  if (id.startsWith('MAN-') && !manualInCases.has(id)) {
    problems.push(`发布清单里的 ${id} 没有登记到 CASES.md`);
  }
}

const automatedCount = [...automatedInCases].filter((id) => referenced.has(id)).length;
const manualCount = manualInCases.size;
if (automatedCount < 140) {
  problems.push(`自动化用例只剩 ${automatedCount} 条，低于 140 条下限`);
}

const byPrefix = {};
for (const id of automatedInCases) {
  const parts = id.split('-');
  const prefix = id.startsWith('CL-') || id.startsWith('EXP-')
    ? `${parts[0]}-${parts[1]}`
    : parts[0];
  byPrefix[prefix] = (byPrefix[prefix] ?? 0) + 1;
}

console.log('用例映射检查');
console.log(`  CASES.md 自动化：${automatedCount}`);
console.log(`  测试代码引用：${referenced.size}`);
console.log(`  人工清单：${manualCount}`);
for (const [prefix, count] of Object.entries(byPrefix).sort()) {
  console.log(`  ${prefix}: ${count}`);
}

if (problems.length > 0) {
  console.error('\n发现问题：');
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  process.exit(1);
}
console.log('\n用例映射完整。');
