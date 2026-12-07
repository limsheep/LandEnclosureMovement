import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/paths.mjs';
import { readAndroid, readEts } from '../lib/source.mjs';

/**
 * 安卓端与其他端「长得一样、行为一样」的源码契约。
 *
 * 这里只钉三类不许退化的结构：改名入口、头像上传、排行榜头像。
 * 具体交互由真机用例（MAN-*）覆盖。
 */

const MINE = 'app/src/main/kotlin/com/landenclosure/app/ui/screens/MineScreen.kt';
const BOARD = 'app/src/main/kotlin/com/landenclosure/app/ui/screens/LeaderboardScreen.kt';
const STATE = 'app/src/main/kotlin/com/landenclosure/app/data/AppState.kt';
const API = 'app/src/main/kotlin/com/landenclosure/app/data/ApiClient.kt';
const IMAGES = 'app/src/main/kotlin/com/landenclosure/app/data/RemoteImages.kt';
const AVATAR_VIEW = 'app/src/main/kotlin/com/landenclosure/app/ui/components/RemoteAvatar.kt';
const ENCODE = 'app/src/main/kotlin/com/landenclosure/app/data/ImageEncode.kt';
const GRADLE = 'app/build.gradle.kts';

test('EXP-ANDROID-01 安卓可以自己改昵称：对话框校验 2–16 字，走 /me/nickname', () => {
  const mine = readAndroid(MINE);
  assert.match(mine, /renameOpen = true/, '点头像旁的昵称要打开改名对话框');
  assert.ok(mine.includes('AlertDialog('), '改名要有个对话框，不能直接改');
  assert.ok(mine.includes('app.appState.rename('), '保存走 AppState.rename');
  assert.ok(mine.includes('"昵称需要 2–16 个字符"'), '长度校验要写清楚范围');
  assert.ok(mine.includes('16 个字符'), '对话框要显示字数上限');

  const state = readAndroid(STATE);
  assert.ok(state.includes('suspend fun rename('), 'AppState 要有 rename');
  assert.ok(state.includes('api.updateNickname('), 'rename 调服务端改名接口');
  assert.ok(state.includes('persistMe()'), '改名后要写回本地缓存');

  const api = readAndroid(API);
  assert.ok(api.includes('"/me/nickname"'), '鸿蒙 http 没有 PATCH，安卓沿用 POST 别名');
});

test('EXP-ANDROID-02 安卓可以从相册换头像：长边 512 压 JPEG 后上传 /me/avatar', () => {
  const mine = readAndroid(MINE);
  assert.ok(mine.includes('rememberLauncherForActivityResult'), '要用系统相册选择器');
  assert.ok(mine.includes('ActivityResultContracts.PickVisualMedia()'), '只选图片');
  assert.ok(mine.includes('ImageEncode.encodeAvatar('), '先压再传，别把原图塞进请求');
  assert.ok(mine.includes('app.appState.changeAvatar('), '上传走 AppState.changeAvatar');
  assert.ok(mine.includes('RemoteAvatar('), '头像位置要显示真实头像');

  const encode = readAndroid(ENCODE);
  assert.ok(encode.includes('const val AVATAR_SIDE = 512'));
  assert.ok(encode.includes('const val AVATAR_QUALITY = 88'));
  assert.ok(encode.includes('fun encodeAvatar('));

  const state = readAndroid(STATE);
  assert.ok(state.includes('suspend fun changeAvatar('));
  assert.ok(state.includes('api.uploadAvatar('));

  const api = readAndroid(API);
  assert.ok(api.includes('"/me/avatar"'));
});

test('EXP-ANDROID-03 排行榜显示对手头像：复用 OkHttp + LruCache，不额外引图片库', () => {
  const board = readAndroid(BOARD);
  assert.ok(board.includes('RemoteAvatar('), '排行榜行内要渲染头像');
  assert.ok(board.includes('entry.user.avatarUrl'), '头像地址来自服务端返回的 avatarUrl');
  assert.ok(!board.includes('nickname.take(1)'), '不要再用首字圆底顶替头像');

  const images = readAndroid(IMAGES);
  assert.ok(images.includes('LruCache'), '要有限内存的缓存');
  assert.ok(images.includes('OkHttpClient'), '用已有 OkHttp 取图');
  assert.ok(images.includes('count() > MAX_BYTES') || images.includes('size > MAX_BYTES'),
    '单张要限大小，避免大图拖慢列表');
  assert.ok(images.includes('getOrPut'), '同一地址只发一次请求');

  const view = readAndroid(AVATAR_VIEW);
  assert.ok(view.includes('if (image != null)'), '取不到图要回落到首字');
  assert.ok(view.includes('ContentScale.Crop'));

  const gradle = fs.readFileSync(path.join(ROOT, 'code', 'android', GRADLE), 'utf8');
  assert.ok(!/coil|glide|picasso/i.test(gradle), '不为一张头像引图片库');

  // 鸿蒙端同期已经有头像渲染，两端表现才一致。
  const harmonyBoard = readEts('pages/LeaderboardPage.ets');
  assert.ok(harmonyBoard.includes('this.avatar(entry.user'), '鸿蒙排行榜也要画头像');
});
