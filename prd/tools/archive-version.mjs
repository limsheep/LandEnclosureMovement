#!/usr/bin/env node
/**
 * PRD / UX 版本归档。
 *
 * 用法：
 *   node prd/tools/archive-version.mjs 2.0 --status "已评审" --note "2.0 定稿"
 *   node prd/tools/archive-version.mjs 0.9 --from-git 611de03 --status "已评审（历史）"
 *
 * 产物：prd/versions/v<version>/{PRD.md,UX.md,meta.json}
 * 已存在的版本默认拒绝覆盖；--force 仅用于修归档脚本本身，不要覆盖已评审快照。
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PRD_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_DIR = path.resolve(PRD_DIR, '..');
const FILES = ['PRD.md', 'UX.md'];

function fail(message) {
  console.error(`[archive] ${message}`);
  process.exit(1);
}

function argValue(args, name, fallback = null) {
  const index = args.indexOf(name);
  if (index < 0) {
    return fallback;
  }
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) {
    fail(`${name} 需要一个值`);
  }
  return value;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/** 归档目录比根目录深一层，修正指向版本管理首页、历史快照与根目录文件的相对链接。 */
function forArchive(text) {
  return text
    .replace(/\]\(\.\/README\.md\)/g, '](../../README.md)')
    .replace(/\]\(\.\/versions\//g, '](../versions/')
    .replace(/\]\(\.\.\/VERSIONING\.md\)/g, '](../../../VERSIONING.md)')
    .replace(/\]\(\.\/REVIEW-v1\.md\)/g, '](../../REVIEW-v1.md)');
}

function git(args) {
  return execFileSync('git', args, { cwd: REPO_DIR, encoding: 'utf8' }).trim();
}

const args = process.argv.slice(2);
const version = args[0];
if (!version || version.startsWith('--')) {
  fail('用法：node prd/tools/archive-version.mjs <version> [--from-git <rev>] [--status <text>] [--note <text>] [--force]');
}
if (!/^\d+\.\d+(\.\d+)?$/.test(version)) {
  fail(`版本号必须是 MAJOR.MINOR 或 MAJOR.MINOR.PATCH：${version}`);
}

const fromGit = argValue(args, '--from-git');
const status = argValue(args, '--status', '已评审');
const note = argValue(args, '--note', '');
const force = args.includes('--force');
const target = path.join(PRD_DIR, 'versions', `v${version}`);

let existingReadme = null;
if (fs.existsSync(target)) {
  if (!force) {
    fail(`${path.relative(REPO_DIR, target)} 已存在；历史快照不可覆盖。确需重建加 --force。`);
  }
  const readmePath = path.join(target, 'README.md');
  if (fs.existsSync(readmePath)) {
    existingReadme = fs.readFileSync(readmePath, 'utf8');
  }
  fs.rmSync(target, { recursive: true, force: true });
}

const readFile = (name) => {
  if (fromGit) {
    try {
      return execFileSync('git', ['show', `${fromGit}:prd/${name}`], {
        cwd: REPO_DIR,
        encoding: 'utf8'
      });
    } catch {
      fail(`git ${fromGit}:prd/${name} 不存在`);
    }
  }
  const file = path.join(PRD_DIR, name);
  if (!fs.existsSync(file)) {
    fail(`${file} 不存在`);
  }
  return fs.readFileSync(file, 'utf8');
};

const docs = {};
for (const name of FILES) {
  docs[name] = forArchive(readFile(name));
}

const sourceCommit = git(['rev-parse', '--short', 'HEAD']);
let dirty = false;
if (!fromGit) {
  const changes = execFileSync('git', ['status', '--porcelain', '--', 'prd/PRD.md', 'prd/UX.md'], {
    cwd: REPO_DIR,
    encoding: 'utf8'
  }).trim();
  dirty = changes.length > 0;
}

const meta = {
  version: `v${version}`,
  status,
  archivedAt: new Date().toISOString(),
  source: fromGit ? `git:${fromGit}` : 'working-tree',
  sourceCommit: fromGit || sourceCommit,
  dirty,
  note,
  files: Object.fromEntries(
    Object.entries(docs).map(([name, text]) => [
      name,
      { sha256: sha256(text), bytes: Buffer.byteLength(text, 'utf8') }
    ])
  )
};

fs.mkdirSync(target, { recursive: true });
for (const [name, text] of Object.entries(docs)) {
  fs.writeFileSync(path.join(target, name), text, 'utf8');
}
fs.writeFileSync(path.join(target, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

const generatedReadme = [
  `# v${version} · ${status}`,
  '',
  '| 项 | 内容 |',
  '| --- | --- |',
  `| 状态 | ${status} |`,
  `| 归档 | ${meta.archivedAt.slice(0, 10)} |`,
  `| 来源 | ${meta.source}（${meta.sourceCommit}${meta.dirty ? '，dirty' : ''}） |`,
  '| 文档 | [PRD.md](./PRD.md) · [UX.md](./UX.md) |',
  '| 元数据 | [meta.json](./meta.json) |',
  '',
  '本目录只读。修订请新建 patch 快照，不直接修改这里。',
  '',
  '- 返回 [产品文档版本管理](../../README.md)',
  '- 查看 [当前版本](../../PRD.md)'
].join('\n');
fs.writeFileSync(
  path.join(target, 'README.md'),
  existingReadme !== null ? existingReadme : `${generatedReadme}\n`,
  'utf8'
);

console.log(`[archive] 已归档 v${version} → ${path.relative(REPO_DIR, target)}`);
console.log(`[archive] 来源 ${meta.source}，状态 ${status}，${FILES.length} 份文档`);
for (const [name, info] of Object.entries(meta.files)) {
  console.log(`[archive]   ${name}  ${info.bytes} bytes  ${info.sha256.slice(0, 12)}…`);
}
if (dirty) {
  console.log('[archive] 注意：来源工作树有未提交改动，meta.json 已标记 dirty=true。');
}
