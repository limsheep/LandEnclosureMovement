/**
 * 体验测试的服务端夹具。
 *
 * - startServer()：在进程内起一个真实 Express HTTP 服务（真实路由、真实结算、
 *   真实 JSON 存储），但数据放在内存里，用例之间互不影响。适合大部分体验链路。
 * - startServerProcess()：用 `node src/server.js` 起真实进程 + 临时数据文件，
 *   用于验证部署入口、健康检查、重启持久化与生产开关。
 *
 * 两种方式都使用真实 HTTP，不使用函数级 mock。
 */

import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createApp } from '../../code/server/src/api.js';
import { createStore } from '../../code/server/src/store.js';
import { SERVER_DIR, TMP_DIR } from './paths.mjs';

/** 一个带 token 的 HTTP 客户端；错误响应也原样返回，便于断言错误码。 */
export function createApi(base) {
  const api = {
    base,

    async raw(method, requestPath, { token, body, headers = {}, rawBody } = {}) {
      const requestHeaders = { accept: 'application/json', ...headers };
      if (token) {
        requestHeaders.authorization = `Bearer ${token}`;
      }
      if (body !== undefined) {
        requestHeaders['content-type'] = 'application/json';
      }
      const response = await fetch(base + requestPath, {
        method,
        headers: requestHeaders,
        body: rawBody !== undefined
          ? rawBody
          : (body === undefined ? undefined : JSON.stringify(body))
      });
      const text = await response.text();
      let parsed = null;
      if (text.length > 0) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }
      return { status: response.status, body: parsed, text };
    },

    async ok(method, requestPath, options = {}) {
      const result = await api.raw(method, requestPath, options);
      if (result.status < 200 || result.status >= 300) {
        throw new Error(
          `${method} ${requestPath} -> ${result.status} ${JSON.stringify(result.body)}`
        );
      }
      return result.body;
    }
  };
  return api;
}

/** 进程内真实 HTTP 服务。头像写到 test/.tmp 下的临时目录，close 时清理。 */
export async function startServer({
  allowDevAuth = true,
  huaweiAuth = null,
  adminToken = '',
  avatarDir = null
} = {}) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(TMP_DIR, 'server-'));
  const resolvedAvatarDir = avatarDir ?? path.join(workDir, 'avatars');
  const store = createStore({ filePath: null, avatarDir: resolvedAvatarDir });
  const app = createApp({
    store,
    allowDevAuth,
    adminToken,
    ...(huaweiAuth === null ? {} : { huaweiAuth })
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const api = createApi(`http://127.0.0.1:${port}/v1`);

  return {
    api,
    store,
    server,
    base: api.base,
    avatarDir: resolvedAvatarDir,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  };
}

/** 找一个本机空闲端口。 */
export async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function waitForHttp(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = async () => {
      try {
        const response = await fetch(url);
        if (response.ok) {
          resolve();
          return;
        }
      } catch {
        // 服务还没起来
      }
      if (Date.now() >= deadline) {
        reject(new Error(`服务在 ${timeoutMs}ms 内没有就绪：${url}`));
        return;
      }
      setTimeout(attempt, 150);
    };
    attempt();
  });
}

/**
 * 用 `node src/server.js` 起真实进程。
 * dataFile 为空时自动创建 test/.tmp/<name>/db.json，返回的 cleanup 会删掉。
 */
export async function startServerProcess({
  name = 'server',
  allowDevAuth = true,
  dataFile = null,
  env = {}
} = {}) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(TMP_DIR, `${name}-`));
  const resolvedDataFile = dataFile ?? path.join(workDir, 'db.json');
  const port = await freePort();
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_FILE: resolvedDataFile,
      ALLOW_DEV_AUTH: allowDevAuth ? '1' : '0',
      ...env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  const logs = [];
  child.stdout.on('data', (chunk) => logs.push(chunk.toString()));
  child.stderr.on('data', (chunk) => logs.push(chunk.toString()));

  const api = createApi(`http://127.0.0.1:${port}/v1`);
  try {
    await waitForHttp(`${api.base}/health`);
  } catch (error) {
    child.kill('SIGKILL');
    throw new Error(`${error.message}\n日志：\n${logs.join('')}`);
  }

  return {
    api,
    child,
    port,
    dataFile: resolvedDataFile,
    logs,

    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) {
        return;
      }
      await new Promise((resolve) => {
        child.once('exit', resolve);
        child.kill('SIGTERM');
        setTimeout(() => child.kill('SIGKILL'), 4000).unref();
      });
    },

    async cleanup() {
      await this.stop?.();
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  };
}

/** 登录（开发登录），返回 { token, user }。 */
export async function login(api, nickname = '体验跑者') {
  return api.ok('POST', '/auth/dev', { body: { nickname } });
}
