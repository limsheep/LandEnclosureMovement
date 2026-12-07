/**
 * 把外部头像（华为账号给的临时链接、网页授权拿到的 picture）抓回来，落进我们自己的头像存储。
 *
 * 为什么需要：安卓端登录时传的是 `account.avatarUri`，那是本机的 content:// 或临时 CDN 链接，
 * 直接存库后别的端根本加载不到 —— 于是「你的头像只有自己看得见」。
 * 这里只接受 http(s)、限制大小与类型、按文件头确认格式，任何一步不满足就当没拿到头像，
 * 走首字兜底，绝不把外链写进用户资料。
 */

export const AVATAR_MIME_EXT = Object.freeze({
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
});

export const AVATAR_FETCH_TIMEOUT_MS = 5000;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

/** 校验文件头，避免把伪装成图片的东西存进静态目录。 */
export function magicMatches(buffer, ext) {
  if (!Buffer.isBuffer(buffer)) {
    return false;
  }
  if (ext === 'jpg') {
    return buffer.length >= 3 && buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  }
  if (ext === 'png') {
    return buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
  }
  if (ext === 'webp') {
    return buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

/**
 * 抓取并校验一张头像。成功返回 `{ buffer, ext }`，任何失败都返回 null（调用方保持首字兜底）。
 */
export async function fetchAvatarImage(url, options = {}) {
  const {
    fetchImpl = fetch,
    timeoutMs = AVATAR_FETCH_TIMEOUT_MS,
    maxBytes = AVATAR_MAX_BYTES
  } = options;
  if (typeof url !== 'string') {
    return null;
  }
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed) || trimmed.length > 2048) {
    return null;
  }
  try {
    const response = await fetchImpl(trimmed, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'image/jpeg,image/png,image/webp' }
    });
    if (!response || !response.ok) {
      return null;
    }
    const header = String(response.headers?.get?.('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const known = AVATAR_MIME_EXT[header];
    const declared = Number(response.headers?.get?.('content-length') ?? 0);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return null;
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 16 || buffer.length > maxBytes) {
      return null;
    }
    const ext = known ?? sniffExt(buffer);
    if (!ext || !magicMatches(buffer, ext)) {
      return null;
    }
    return { buffer, ext };
  } catch {
    return null;
  }
}

/** content-type 缺失时按文件头猜格式。 */
export function sniffExt(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
    return 'jpg';
  }
  if (buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) {
    return 'png';
  }
  if (buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'webp';
  }
  return null;
}

/**
 * 抓回来、存进 `store`，返回可以直接发给客户端的绝对地址；失败返回 null。
 */
export async function importAvatarFromUrl({ store, userId, url, publicBase, fetchImpl } = {}) {
  if (!store || typeof userId !== 'string' || userId.length === 0) {
    return null;
  }
  if (typeof publicBase !== 'string' || publicBase.length === 0) {
    return null;
  }
  const image = await fetchAvatarImage(url, { fetchImpl });
  if (!image) {
    return null;
  }
  try {
    const name = store.saveAvatar(userId, image.buffer, image.ext);
    return `${publicBase.replace(/\/+$/, '')}/v1/avatars/${name}?v=${Date.now()}`;
  } catch {
    return null;
  }
}
