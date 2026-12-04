/**
 * 把鸿蒙客户端 common/ 下的纯逻辑（.ets）临时转成 TypeScript 模块（.mts），
 * 交给 Node 的 `--experimental-transform-types` 运行。
 *
 * 只处理不依赖 ArkUI / @kit 的文件：Types、SportConfig、Format、Copy、
 * Closure、Geo、Coord、Theme。这样 Format/Copy/Closure 这些直接决定
 * 体验文案与收口提示的逻辑可以在本机无设备、无 DevEco 的情况下被真实执行，
 * 而不是靠字符串断言源码。
 *
 * 转换只做两件事：
 *   1. .ets -> .mts 文件名；
 *   2. 相对导入 `./X` -> `./X.mts`（Node ESM 需要显式扩展名）。
 * 语法层面由 Node 的类型擦除处理，不改变代码。
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ETS_DIR, TMP_DIR } from './paths.mjs';

/** common 下可以被 Node 直接执行的纯逻辑模块。 */
export const COMMON_MODULES = Object.freeze([
  'Types',
  'SportConfig',
  'Format',
  'Copy',
  'Closure',
  'Geo',
  'Coord',
  'Theme',
  'FeedbackLabels',
  'Version'
]);

export function clientLogicDir() {
  return path.join(TMP_DIR, 'client-logic');
}

/**
 * 生成临时模块。幂等：每次覆盖写入，避免旧内容影响下一次运行。
 * 返回输出目录。
 */
export function buildClientLogic() {
  const outDir = clientLogicDir();
  fs.mkdirSync(outDir, { recursive: true });

  for (const name of COMMON_MODULES) {
    const source = path.join(ETS_DIR, 'common', `${name}.ets`);
    const text = fs.readFileSync(source, 'utf8');
    const rewritten = text.replace(
      /from '\.\/([A-Za-z0-9_]+)'/g,
      "from './$1.mts'"
    );
    fs.writeFileSync(path.join(outDir, `${name}.mts`), rewritten, 'utf8');
  }

  return outDir;
}

/**
 * 动态加载一个或多个 common 模块，返回合并后的导出。
 * 必须在调用前完成 buildClientLogic()；本函数会自己再保证一次。
 */
export async function importCommon(...names) {
  const outDir = buildClientLogic();
  const merged = {};
  for (const name of names) {
    if (!COMMON_MODULES.includes(name)) {
      throw new Error(`不支持的 common 模块：${name}`);
    }
    const file = path.join(outDir, `${name}.mts`);
    Object.assign(merged, await import(pathToFileURL(file).href));
  }
  return merged;
}

/** 测试文件在运行期检查 Node 是否带类型擦除参数，给出可执行的提示。 */
export function assertTypeScriptRuntime() {
  if (!process.execArgv.includes('--experimental-transform-types')) {
    throw new Error(
      '客户端逻辑用例需要 Node 类型擦除：请用 `node test/run-all.mjs` 运行，' +
      '或 `node --experimental-transform-types --test test/client-logic/*.test.mjs`'
    );
  }
}
