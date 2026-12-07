import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startTestServer } from './helpers.js';
import { fetchAvatarImage, importAvatarFromUrl, magicMatches, sniffExt } from '../src/avatar-import.js';

// 1x1 transparent PNG.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n1cAAAAASUVORK5CYII=';
const JPEG_MAGIC = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46,
  0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);

test('外部头像只认 http(s) 图片：抓得回来才落盘，content:// 一律忽略', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'le-avatar-import-'));
  const env = await startTestServer({
    filePath: path.join(dir, 'db.json'),
    avatarDir: path.join(dir, 'avatars')
  });

  const pngBytes = Buffer.from(PNG_BASE64, 'base64');
  let seenAccept = '';
  const server = http.createServer((req, res) => {
    seenAccept = String(req.headers.accept ?? '');
    if (req.url === '/avatar.png') {
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(pngBytes.length) });
      res.end(pngBytes);
      return;
    }
    if (req.url === '/avatar-no-type') {
      // content-type 缺失时按文件头认格式。
      res.writeHead(200, {});
      res.end(pngBytes);
      return;
    }
    if (req.url === '/avatar.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<html><body>不是图片</body></html>');
      return;
    }
    if (req.url === '/avatar-fake.png') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(Buffer.from('definitely not a png'));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await env.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // 1) 正常抓取：带 accept 头，认出 png。
  const fetched = await fetchAvatarImage(`${base}/avatar.png`);
  assert.equal(fetched.ext, 'png');
  assert.deepEqual(fetched.buffer, pngBytes);
  assert.match(seenAccept, /image\/png/);

  // 2) 没有 content-type 时按文件头兜底。
  const sniffed = await fetchAvatarImage(`${base}/avatar-no-type`);
  assert.equal(sniffed.ext, 'png');

  // 3) 非图片、伪装成 png 的文本、404、非 http 协议都拿不到。
  assert.equal(await fetchAvatarImage(`${base}/avatar.html`), null);
  assert.equal(await fetchAvatarImage(`${base}/avatar-fake.png`), null);
  assert.equal(await fetchAvatarImage(`${base}/missing.png`), null);
  assert.equal(await fetchAvatarImage('content://media/external/images/1'), null);
  assert.equal(await fetchAvatarImage('file:///etc/passwd'), null);

  // 4) 抓回来之后落进我们自己的头像目录，地址指向 /v1/avatars/。
  const user = env.store.createUser({ openId: 'huawei:import-test', nickname: '回源头像' });
  const imported = await importAvatarFromUrl({
    store: env.store,
    userId: user.id,
    url: `${base}/avatar.png`,
    publicBase: 'https://example.test/'
  });
  assert.match(imported, /^https:\/\/example\.test\/v1\/avatars\/[0-9a-f-]{36}\.png\?v=\d+$/);
  const saved = env.store.avatarPath(`${user.id}.png`);
  assert.ok(saved && fs.existsSync(saved));
  assert.deepEqual(fs.readFileSync(saved), pngBytes);

  // 5) 拿不到时返回 null，不会留下任何文件。
  const other = env.store.createUser({ openId: 'huawei:import-test-2', nickname: '无头像' });
  assert.equal(await importAvatarFromUrl({
    store: env.store,
    userId: other.id,
    url: 'content://media/external/images/42',
    publicBase: 'https://example.test'
  }), null);
  assert.equal(env.store.avatarPath(`${other.id}.png`), null);
});

test('头像文件头与格式推断', () => {
  assert.equal(magicMatches(Buffer.from(PNG_BASE64, 'base64'), 'png'), true);
  assert.equal(magicMatches(JPEG_MAGIC, 'jpg'), true);
  assert.equal(magicMatches(Buffer.from('RIFFxxxxWEBPyyyy', 'ascii'), 'webp'), true);
  assert.equal(magicMatches(Buffer.from('nope'), 'png'), false);
  assert.equal(magicMatches(Buffer.from('nope'), 'gif'), false);

  assert.equal(sniffExt(Buffer.from(PNG_BASE64, 'base64')), 'png');
  assert.equal(sniffExt(JPEG_MAGIC), 'jpg');
  assert.equal(sniffExt(Buffer.from('RIFFxxxxWEBPyyyy', 'ascii')), 'webp');
  assert.equal(sniffExt(Buffer.from('nope')), null);
});
