import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const versionFile = path.join(rootDir, 'version.json');

let cached = null;

/** 版本单一来源是仓库根目录 version.json，构建时由 scripts/version.mjs 同步。 */
export function versionInfo() {
  if (cached !== null) {
    return cached;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
    cached = {
      versionName: String(parsed.versionName ?? '0.0.0'),
      versionCode: Number(parsed.versionCode ?? 0),
      buildNumber: Number(parsed.buildNumber ?? 0),
      updatedAt: String(parsed.updatedAt ?? ''),
      changelog: Array.isArray(parsed.changelog) ? parsed.changelog : []
    };
  } catch {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    cached = {
      versionName: String(pkg.version ?? '0.0.0'),
      versionCode: 0,
      buildNumber: 0,
      updatedAt: '',
      changelog: []
    };
  }
  return cached;
}
