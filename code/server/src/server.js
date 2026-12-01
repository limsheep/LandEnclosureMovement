/**
 * 服务启动入口。
 *
 * 环境变量：
 * - HOST           监听地址，默认 0.0.0.0；反向代理后面部署时设 127.0.0.1
 * - PORT           监听端口，默认 8787
 * - DATA_FILE      JSON 快照路径，默认 <server>/data/db.json
 * - ALLOW_DEV_AUTH 为 1 时开放 POST /v1/auth/dev
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './api.js';
import { createStore } from './store.js';
import { createHuaweiAuth, huaweiConfigFromEnv } from './huawei.js';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const host = process.env.HOST ?? '0.0.0.0';
const port = Number(process.env.PORT ?? 8787);
const dataFile = process.env.DATA_FILE
  ? path.resolve(process.env.DATA_FILE)
  : path.join(rootDir, 'data', 'db.json');
const allowDevAuth = process.env.ALLOW_DEV_AUTH === '1';

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`PORT 无效: ${process.env.PORT}`);
  process.exit(1);
}

const store = createStore({ filePath: dataFile });
const huaweiConfig = huaweiConfigFromEnv();
const huaweiAuth = createHuaweiAuth(huaweiConfig);
const app = createApp({ store, allowDevAuth, huaweiAuth });

const server = app.listen(port, host, () => {
  console.log(`圈地运动服务端已启动: http://${host}:${port}/v1`);
  console.log(`数据文件: ${dataFile}`);
  console.log(`开发登录: ${allowDevAuth ? '开放 POST /v1/auth/dev' : '关闭'}`);
  console.log(`华为登录: Client ID ${huaweiConfig.clientId}` +
    (huaweiConfig.clientSecret.length > 0
      ? '，授权码 + ID Token 校验'
      : '，仅 ID Token JWKS 校验（未配置 HUAWEI_CLIENT_SECRET）'));
});

function shutdown(signal) {
  console.log(`收到 ${signal}，正在关闭...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export { app, server, store };
