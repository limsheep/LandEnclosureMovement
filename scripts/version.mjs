#!/usr/bin/env node
/**
 * 版本单一来源：version.json
 *
 * 每次构建前执行：
 *   node scripts/version.mjs bump --note "本次改了什么"
 *
 * 会同时更新：
 *   - code/harmony/AppScope/app.json5        versionName / versionCode
 *   - code/harmony/.../common/Version.ets    客户端可读常量
 *   - code/server/version.json               服务端 /v1/version
 *   - code/server/package.json               version
 *   - CHANGELOG.md
 *
 * 版本规则：
 *   - versionCode = major * 1_000_000 + minor * 1_000 + patch
 *   - 每次 bump 默认递增 patch，可用 --minor / --major 升位
 *   - buildNumber 每次 bump 必增；changelog 每次必记
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const versionFile = path.join(root, 'version.json');
const appJson5 = path.join(root, 'code/harmony/AppScope/app.json5');
const clientVersionEts = path.join(
  root, 'code/harmony/entry/src/main/ets/common/Version.ets');
const serverVersionFile = path.join(root, 'code/server/version.json');
const serverPackage = path.join(root, 'code/server/package.json');
const changelogFile = path.join(root, 'CHANGELOG.md');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function parseFlags(argv) {
  const flags = { kind: 'patch', note: '', date: '' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--major' || arg === '--minor' || arg === '--patch') {
      flags.kind = arg.slice(2);
    } else if (arg === '--note') {
      flags.note = String(argv[++i] ?? '').trim();
    } else if (arg.startsWith('--note=')) {
      flags.note = arg.slice('--note='.length).trim();
    } else if (arg === '--date') {
      flags.date = String(argv[++i] ?? '').trim();
    } else if (arg.startsWith('--date=')) {
      flags.date = arg.slice('--date='.length).trim();
    }
  }
  return flags;
}

function bumpVersion(name, kind) {
  const parts = name.split('.').map((part) => Number(part));
  while (parts.length < 3) {
    parts.push(0);
  }
  let [major, minor, patch] = parts;
  if (kind === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (kind === 'minor') {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }
  if (patch >= 1000) {
    minor += 1;
    patch = 0;
  }
  return `${major}.${minor}.${patch}`;
}

function versionCodeOf(name) {
  const [major, minor, patch] = name.split('.').map((part) => Number(part));
  return major * 1000000 + minor * 1000 + patch;
}

function today() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60 * 1000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

function renderChangelog(version) {
  const lines = [
    '# Changelog',
    '',
    '格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，',
    '版本号采用 SemVer；每次构建由 `node scripts/version.mjs bump --note "..."` 自动递增',
    '`versionName` / `versionCode` / `buildNumber` 并写入本文件。',
    ''
  ];
  for (const entry of version.changelog) {
    lines.push(`## [${entry.version}] - ${entry.date}`, '');
    for (const note of entry.notes) {
      lines.push(`- ${note}`);
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

function syncDerived(version) {
  const app = fs.readFileSync(appJson5, 'utf8');
  const nextApp = app
    .replace(/"versionCode"\s*:\s*\d+/, `"versionCode": ${version.versionCode}`)
    .replace(/"versionName"\s*:\s*"[^"]*"/,
      `"versionName": "${version.versionName}"`);
  fs.writeFileSync(appJson5, nextApp, 'utf8');

  const ets = [
    '/**',
    ' * 自动生成，请勿手改；由 scripts/version.mjs 写入。',
    ' */',
    'export class AppVersion {',
    `  static readonly NAME: string = '${version.versionName}';`,
    `  static readonly CODE: number = ${version.versionCode};`,
    `  static readonly BUILD: number = ${version.buildNumber};`,
    `  static readonly UPDATED_AT: string = '${version.updatedAt}';`,
    '}',
    ''
  ].join('\n');
  fs.writeFileSync(clientVersionEts, ets, 'utf8');

  writeJson(serverVersionFile, version);

  const pkg = readJson(serverPackage);
  pkg.version = version.versionName;
  writeJson(serverPackage, pkg);

  fs.writeFileSync(changelogFile, renderChangelog(version), 'utf8');
}

function show(version) {
  console.log(`versionName=${version.versionName} versionCode=${version.versionCode} ` +
    `build=${version.buildNumber} updatedAt=${version.updatedAt}`);
}

function main() {
  const command = process.argv[2] ?? 'show';
  if (!fs.existsSync(versionFile)) {
    throw new Error(`missing ${versionFile}`);
  }
  const version = readJson(versionFile);

  if (command === 'show') {
    show(version);
    return;
  }
  if (command === 'sync') {
    syncDerived(version);
    show(version);
    return;
  }
  if (command !== 'bump') {
    throw new Error(`unknown command: ${command}`);
  }

  const flags = parseFlags(process.argv.slice(3));
  if (!flags.note) {
    throw new Error('bump requires --note "本次改了什么"');
  }
  const nextName = bumpVersion(version.versionName, flags.kind);
  version.versionName = nextName;
  version.versionCode = versionCodeOf(nextName);
  version.buildNumber = Number(version.buildNumber ?? 0) + 1;
  version.updatedAt = new Date().toISOString();
  version.changelog.unshift({
    version: nextName,
    versionCode: version.versionCode,
    date: flags.date || today(),
    notes: [flags.note]
  });
  writeJson(versionFile, version);
  syncDerived(version);
  show(version);
}

main();
