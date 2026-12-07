/**
 * 测试目录约定。
 *
 * 所有路径都相对仓库根解析，保证从任意工作目录执行 run-all 都能找到
 * 客户端源码与服务端源码。
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TEST_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const ROOT = path.dirname(TEST_DIR);
export const HARMONY_DIR = path.join(ROOT, 'code', 'harmony');
export const ETS_DIR = path.join(HARMONY_DIR, 'entry', 'src', 'main', 'ets');
export const RESOURCES_DIR = path.join(HARMONY_DIR, 'entry', 'src', 'main', 'resources');
export const SERVER_DIR = path.join(ROOT, 'code', 'server');
export const ANDROID_DIR = path.join(ROOT, 'code', 'android');
export const TMP_DIR = path.join(TEST_DIR, '.tmp');
export const CASES_FILE = path.join(TEST_DIR, 'cases', 'CASES.md');
export const CHECKLIST_FILE = path.join(TEST_DIR, 'cases', 'RELEASE-CHECKLIST.md');

export function etsPath(...parts) {
  return path.join(ETS_DIR, ...parts);
}
