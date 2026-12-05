import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { matrix } from './matrix.mjs';

/**
 * 检查 72 张基线是否齐。默认只报告；准出时用 --require-all 让缺失退出 1。
 */
const dir = resolve(process.argv.includes('--dir')
  ? process.argv[process.argv.indexOf('--dir') + 1]
  : 'test/visual/baselines');
const requireAll = process.argv.includes('--require-all');

if (!existsSync(dir)) {
  console.error(`基线目录不存在：${dir}`);
  process.exit(requireAll ? 1 : 0);
}

const present = new Set(readdirSync(dir).filter((name) => name.endsWith('.jpg')));
const missing = matrix().filter((entry) => !present.has(entry.name));
const extra = [...present].filter((name) => !matrix().some((entry) => entry.name === name));

console.log(`基线：${present.size - extra.length}/72`);
if (extra.length > 0) {
  console.log(`矩阵外文件 ${extra.length} 张：${extra.slice(0, 8).join(', ')}`);
}
if (missing.length > 0) {
  console.log(`缺失 ${missing.length} 张：`);
  for (const entry of missing) {
    console.log(`  ${entry.name}（${entry.label} / ${entry.theme} / ${entry.mode}）`);
  }
}

if (requireAll && missing.length > 0) {
  process.exit(1);
}
