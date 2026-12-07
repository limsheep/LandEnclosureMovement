/**
 * 源码级契约检查的读取工具。
 *
 * 只用于“产品不允许轻易改掉的结构约束”：权限声明、页面注册、文案集中、
 * 无障碍旁白、起终点标记接线等。行为本身仍由 experience/client-logic 覆盖。
 */

import fs from 'node:fs';
import path from 'node:path';
import { ANDROID_DIR, ETS_DIR, HARMONY_DIR, RESOURCES_DIR } from './paths.mjs';

export function readEts(relativePath) {
  return fs.readFileSync(path.join(ETS_DIR, relativePath), 'utf8').replace(/\r\n/g, '\n');
}

export function readHarmony(relativePath) {
  return fs.readFileSync(path.join(HARMONY_DIR, relativePath), 'utf8').replace(/\r\n/g, '\n');
}

/** 读安卓工程源码（相对 `code/android`），换行统一成 LF 便于断言。 */
export function readAndroid(relativePath) {
  return fs.readFileSync(path.join(ANDROID_DIR, relativePath), 'utf8').replace(/\r\n/g, '\n');
}

export function readResource(relativePath) {
  return fs.readFileSync(path.join(RESOURCES_DIR, relativePath), 'utf8').replace(/\r\n/g, '\n');
}

export function readJsonResource(relativePath) {
  return JSON.parse(readResource(relativePath));
}

/** 递归列出 .ets 源文件（相对 ets 根）。 */
export function listEtsFiles(relativeDir = '.') {
  const root = path.join(ETS_DIR, relativeDir);
  const out = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      out.push(...listEtsFiles(path.relative(ETS_DIR, full)));
    } else if (entry.name.endsWith('.ets')) {
      out.push(path.relative(ETS_DIR, full));
    }
  }
  return out;
}

/**
 * 提取源码里带中文的字符串字面量。
 * 支持单引号、双引号与反引号，忽略模板插值里的表达式（只取原样文本）。
 */
export function chineseStrings(text) {
  const out = [];
  const pattern = /(['"`])((?:[^'"`\\\n]|\\.)*[\u4e00-\u9fff](?:[^'"`\\\n]|\\.)*)\1/g;
  let match = pattern.exec(text);
  while (match !== null) {
    out.push(match[2]);
    match = pattern.exec(text);
  }
  return out;
}

export function assertContains(text, needle, message = '') {
  if (!text.includes(needle)) {
    throw new Error(`${message || '缺少源码契约'}：${needle}`);
  }
}
