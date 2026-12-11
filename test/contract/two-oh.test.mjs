/**
 * 源码契约 · 2.0 版本新增体验
 *
 * 对应用例：EXP-ONBOARD-01~02、EXP-MAP-12~13、EXP-FEEDBACK-10~11、EXP-FEEDBACK-18、
 * EXP-AVATAR-06、EXP-REC-07、EXP-VERSION-03、EXP-REL-06、EXP-P0-08。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readEts, readHarmony } from '../lib/source.mjs';

function readJson(relativeFromHarmonyRoot) {
  return JSON.parse(readHarmony(relativeFromHarmonyRoot));
}

test('EXP-ONBOARD-01 开场手册三屏：文案、跳过与最后一步按钮', () => {
  const page = readEts('pages/OnboardingPage.ets');
  assert.equal((page.match(/new OnboardingStep\(/g) ?? []).length, 3);
  for (const text of [
    '你走过的路，会变成领地',
    '回到起点附近，盖一枚印',
    '地图会记住你的名字',
    '跑步、骑行、步行各有一张地图。打开定位，沿着路走一圈，闭合的范围会记在你的名下。',
    '运动中能看到还差多少米收口。',
    '领地可以命名、写进编年史，也会被别人覆盖、夺回。'
  ]) {
    assert.ok(page.includes(text), `开场手册缺少：${text}`);
  }
  assert.ok(page.includes("Text('跳过')"));
  assert.ok(page.includes("label: this.isLast() ? '开始制图' : '下一步'"));
  assert.ok(page.includes("AppStorage.setOrCreate<boolean>('onboardingDone', true);"));
});

test('EXP-ONBOARD-02 开场手册只在登录前展示，并本地持久化完成状态', () => {
  const index = readEts('pages/Index.ets');
  assert.ok(index.includes("PersistentStorage.persistProp<boolean>('onboardingDone', false);"));
  assert.ok(index.includes("@StorageLink('onboardingDone') onboarded: boolean = false;"));
  const order = [
    'if (this.loggedIn) {',
    '} else if (!this.onboarded) {',
    'OnboardingPage()',
    '} else {',
    'LoginPage()'
  ].map((needle) => index.indexOf(needle));
  assert.ok(order.every((value) => value >= 0), 'Index 登录/开场/登录页分支不完整');
  for (let i = 1; i < order.length; i++) {
    assert.ok(order[i] > order[i - 1], '分支顺序必须为 已登录 → 未完成开场 → 登录页');
  }
});

test('EXP-MAP-12 地图图例：我的 / 他人 / 待确认，颜色与层色一致', () => {
  const page = readEts('pages/MapPage.ets');
  assert.ok(page.includes('mapOverlay()'));
  for (const label of ["Text('我的')", "Text('他人')", "Text('待确认')"]) {
    assert.ok(page.includes(label), `图例缺少 ${label}`);
  }
  assert.ok(page.includes('backgroundColor(this.tokens().layer(this.sport))'));
  assert.ok(page.includes('backgroundColor(this.tokens().textSecondary)'));
  assert.ok(page.includes('backgroundColor(ThemeService.tokens().accent)'));
  assert.ok(page.includes('.position({ x: 16, y: 200 })'), '图例固定在左上，避开 3.1 加高的头部卡');
});

test('EXP-MAP-13 比例尺随缩放更新：nice 距离 + 米/像素公式', () => {
  const page = readEts('pages/MapPage.ets');
  const canvas = readEts('components/MapCanvas.ets');
  assert.ok(canvas.includes('metersPerPixel(): number'));
  assert.ok(canvas.includes('156543.03392 * Math.cos(lat * Math.PI / 180)'));
  assert.ok(canvas.includes('Math.pow(2, camera.zoom)'));
  assert.ok(page.includes('private updateScale(): void'));
  assert.ok(page.includes('const choices: number[] = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];'));
  assert.ok(page.includes('this.scaleLabel = Format.distance(chosen);'));
  assert.ok(page.includes('this.scaleWidthVp = px2vp(chosen / mpp);'));
  const ready = page.indexOf('private handleMapReady(bridge: MapBridge): void');
  assert.ok(ready >= 0);
  const readyBody = page.slice(ready, ready + 300);
  assert.ok(readyBody.includes('this.updateScale();'), '地图就绪后要更新比例尺');
  const idle = page.indexOf('private onCameraIdle(');
  assert.ok(page.slice(idle, idle + 400).includes('this.updateScale();'), '相机空闲后要更新比例尺');
});

test('EXP-FEEDBACK-10 反馈入口与三个页面都注册在导航里', () => {
  const mine = readEts('pages/MinePage.ets');
  assert.ok(mine.includes("this.entryRow31('feedback', '问题与建议'"));
  assert.ok(mine.includes('Nav.push(Nav.FEEDBACK);'));
  assert.ok(mine.includes("if (key === 'feedback')"));

  const nav = readEts('services/Nav.ets');
  const index = readEts('pages/Index.ets');
  for (const [constant, page] of [
    ['FEEDBACK', 'FeedbackPage'],
    ['FEEDBACK_HISTORY', 'FeedbackHistoryPage'],
    ['FEEDBACK_DETAIL', 'FeedbackDetailPage']
  ]) {
    assert.ok(nav.includes(`static readonly ${constant}: string = '${page}'`), constant);
    assert.ok(index.includes(`name === Nav.${constant}`), `Index 未注册 ${page}`);
    assert.ok(index.includes(`import { ${page} }`), `Index 未导入 ${page}`);
  }
  assert.ok(readEts('services/Nav.ets').includes('feedbackId: string'));
});

test('EXP-FEEDBACK-11 反馈提交/我的反馈/详情：版本、设备、日志、进展与答复', () => {
  const page = readEts('pages/FeedbackPage.ets');
  for (const text of [
    "Text('问题与建议')",
    "Text('我的反馈')",
    "'提交反馈'",
    "Text('已收到')",
    "Text('查看处理进展')",
    "this.toast('请至少写 5 个字')",
    '附带最近应用日志',
    "FeedbackService.get().versionLabel()",
    "FeedbackService.get().deviceLabel()"
  ]) {
    assert.ok(page.includes(text), `反馈页缺少：${text}`);
  }
  assert.ok(page.includes('Nav.push(Nav.FEEDBACK_HISTORY);'));

  const history = readEts('pages/FeedbackHistoryPage.ets');
  for (const text of ['我的反馈', '官方答复', '查看详情', '还没有反馈', '暂时看不到反馈']) {
    assert.ok(history.includes(text), `我的反馈缺少：${text}`);
  }
  assert.ok(history.includes("Nav.push(Nav.FEEDBACK_DETAIL);"));

  const detail = readEts('pages/FeedbackDetailPage.ets');
  for (const text of ['反馈详情', '处理进展', '官方答复', '提交于', '这条反馈暂时打不开']) {
    assert.ok(detail.includes(text), `反馈详情缺少：${text}`);
  }
  assert.ok(detail.includes("Text('状态更新为「' + FeedbackLabels.status(event.status) + '」')"));
});

test('EXP-FEEDBACK-12 联系方式记住上一次成功提交的值，下次自动回填', () => {
  const page = readEts('pages/FeedbackPage.ets');
  // 打开页面时从持久化里回填。
  assert.ok(page.includes("AppStorage.get<string>('feedback.contact')"), '反馈页要读回上次的联系方式');
  assert.ok(page.includes('this.contact = saved;'), '读到后要写进输入框状态');
  // 成功提交后记下来（失败的不记）。
  const submitBlock = /private async submit\(\)[\s\S]*?\n  \}/.exec(page);
  assert.ok(submitBlock !== null, '缺少 submit()');
  assert.ok(submitBlock[0].includes("AppStorage.setOrCreate<string>('feedback.contact'"),
    '提交成功后要保存联系方式');
  assert.ok(submitBlock[0].indexOf('this.submitted = true;') <
    submitBlock[0].indexOf("AppStorage.setOrCreate<string>('feedback.contact'"),
    '保存要发生在提交成功之后');

  // 持久化必须在主框架启动时声明，否则重启就丢。
  const index = readEts('pages/Index.ets');
  assert.ok(index.includes("PersistentStorage.persistProp<string>('feedback.contact', '');"),
    'Index 要持久化 feedback.contact');
});

test('EXP-AVATAR-06 头像入口：2 MB 限制、上传更新与失败提示', () => {
  const mine = readEts('pages/MinePage.ets');
  assert.ok(mine.includes('private pickAvatar(): void'));
  assert.ok(mine.includes('const MAX_AVATAR_BYTES: number = 2 * 1024 * 1024;'));
  assert.ok(mine.includes("this.toast('头像不能超过 2 MB')"));
  assert.ok(mine.includes("this.toast('头像已更新')"));
  assert.ok(mine.includes("this.toast('头像没有更新，请稍后重试')"));
  assert.ok(mine.includes('AuthService.get().updateAvatar(base64, mimeType)'));

  const auth = readEts('services/AuthService.ets');
  assert.ok(auth.includes('async updateAvatar(data: string, mimeType: string)'));
  assert.ok(auth.includes('ApiClient.get().uploadAvatar(data, mimeType)'));
  const client = readEts('services/ApiClient.ets');
  assert.ok(client.includes("this.request(http.RequestMethod.POST, '/me/avatar'"));
});

test('EXP-AVATAR-07 华为登录的头像要回源落盘：只认 http(s) 图片，绝不存外链', () => {
  const api = fs.readFileSync(new URL('../../code/server/src/api.js', import.meta.url), 'utf8');
  assert.ok(api.includes("import { importAvatarFromUrl, magicMatches as avatarMagicMatches } from './avatar-import.js';"),
    '头像回源逻辑要独立成模块，便于单测');
  assert.ok(api.includes("const imported = await importAvatarFromUrl({"), '华为登录时要尝试把头像抓回来');
  assert.ok(api.includes('user = store.updateUser(user.id, { avatarUrl: imported }) ?? user;'),
    '抓回来之后写自己的地址');
  assert.ok(!api.includes('avatarUrl: body.avatarUrl ?? null'), '不能把客户端传来的地址直接存库');

  const importer = fs.readFileSync(new URL('../../code/server/src/avatar-import.js', import.meta.url), 'utf8');
  assert.ok(importer.includes("url.trim()"), '先去首尾空格');
  assert.ok(importer.includes("/^https?:\\/\\//i.test(trimmed)"), '只接受 http(s)，content:// 与 file:// 一律忽略');
  assert.ok(importer.includes('AbortSignal.timeout(timeoutMs)'), '抓取要有超时，别把登录卡住');
  assert.ok(importer.includes('AVATAR_MAX_BYTES'), '要限大小');
  assert.ok(importer.includes('magicMatches(buffer, ext)'), '要校验文件头');
  assert.ok(importer.includes('store.saveAvatar(userId, image.buffer, image.ext)'), '落进自己的头像目录');
});

test('EXP-REC-07 记录云端合并：分页拉取、按 serverId 去重、按时间倒序', () => {
  const service = readEts('services/RecordsService.ets');
  assert.ok(service.includes('const page = await ApiClient.get().listSessions(limit);'));
  assert.ok(service.includes('item.serverId === summary.id'));
  assert.ok(service.includes('this.fromCloud(summary, user.id)'));
  assert.ok(service.includes('await LocalDb.get().saveSession(cloud);'));
  assert.ok(service.includes('finished.sort((a: LocalSession, b: LocalSession): number => b.startedAtMs - a.startedAtMs);'));
  assert.ok(service.includes("session.id = 'cloud-' + summary.id;"));

  const client = readEts('services/ApiClient.ets');
  assert.ok(client.includes('async listSessions(limit: number, before: string = \'\')'));
  assert.ok(client.includes("path += '&before=' + encodeURIComponent(before);"));
});

test('EXP-REC-10 记录本地优先 + 云端缩略图预览', () => {
  const page = readEts('pages/RecordsPage.ets');
  // 结束运动后本机已经落盘，先读本机再后台补云端。
  assert.ok(page.includes('RecordsService.get().listLocal(200)'), '列表要先读本机');
  assert.ok(page.includes('RecordsService.get().syncCloud(200)'), '云端补齐要放后台');

  const service = readEts('services/RecordsService.ets');
  assert.ok(service.includes('async listLocal(limit: number)'), '缺少 listLocal');
  assert.ok(service.includes('async syncCloud(limit: number)'), '缺少 syncCloud');
  assert.ok(service.includes('summary.preview'), '云端记录要带轨迹预览');

  // 列表缩略图：没有点列时用 preview。
  assert.ok(page.includes('decodePreview(item.previewJson)'), '缩略图要用云端预览兜底');

  const local = readEts('services/LocalDb.ets');
  assert.ok(local.includes('preview_json'), '本机要存 preview_json');
  assert.ok(local.includes("ALTER TABLE local_session ADD COLUMN preview_json TEXT"),
    '老库要能补列');

  // 服务端列表下发 preview。
  const api = readHarmony('../../code/server/src/api.js');
  assert.ok(api.includes('preview: sessionPreview(session.points)'), '服务端 /sessions 要下发 preview');
  const store = readHarmony('../../code/server/src/store.js');
  assert.ok(store.includes('export function sessionPreview'), '缺少 sessionPreview');
});

test('EXP-FEEDBACK-13 反馈可附截图：客户端选图压缩上传，后台带令牌查看', () => {
  const page = readEts('pages/FeedbackPage.ets');
  for (const text of ['截图（选填，最多 3 张）', 'PhotoViewPicker', 'encodeScreenshot',
    'this.images', 'removeImage', 'MAX_IMAGES']) {
    assert.ok(page.includes(text), `反馈页缺少：${text}`);
  }
  assert.ok(page.includes('this.includeLogs, this.images'), '提交时要带上截图');

  const service = readEts('services/FeedbackService.ets');
  for (const text of ['async encodeScreenshot', 'image.createImageSource', 'ImagePacker',
    'packing(', 'FeedbackImageBody', "draft.mimeType = 'image/jpeg'"]) {
    assert.ok(service.includes(text), `FeedbackService 缺少：${text}`);
  }

  const api = readHarmony('../../code/server/src/api.js');
  assert.ok(api.includes('const FEEDBACK_MAX_IMAGES = 3;'), '服务端要限制张数');
  assert.ok(api.includes('store.saveFeedbackImage('), '服务端要落盘截图');
  assert.ok(api.includes("'/admin/feedback/:id/image/:index'"), '缺少管理员看图路由');
  assert.ok(api.includes('imageCount'), '用户端详情要给截图数量');

  const store = readHarmony('../../code/server/src/store.js');
  assert.ok(store.includes('saveFeedbackImage(feedbackId, index, buffer, ext)'));
  assert.ok(store.includes('feedbackImagePath(name)'));
  assert.ok(store.includes('removeFeedbackImages(removed)'));

  const adminUi = readHarmony('../../code/server/src/admin-ui.js');
  assert.ok(adminUi.includes('/image/'), '后台要能取截图');
  assert.ok(adminUi.includes('URL.createObjectURL'), '后台用 blob 展示截图');
});

test('EXP-FEEDBACK-14 后台一键导出：按筛选导出 xlsx，明细与统计两张表', () => {
  const api = readHarmony('../../code/server/src/api.js');
  assert.ok(api.includes("router.get('/admin/feedback/export.xlsx'"),
    '缺少导出路由');
  assert.ok(api.indexOf("'/admin/feedback/export.xlsx'") < api.indexOf("'/admin/feedback/:id'"),
    '导出路由要排在 :id 之前，否则会被当成 id');
  assert.ok(api.includes('store.listFeedback({ status, type, platform, q, limit, offset: 0 })'),
    '导出复用同一套筛选，不另写一套查询');
  assert.ok(api.includes("'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'"),
    '要声明 xlsx 的 content type');
  assert.ok(api.includes("filename*=UTF-8"), '中文文件名按 RFC 5987');
  assert.ok(api.includes('name: \'反馈明细\'') && api.includes('name: \'统计\''),
    '导出两张表：明细与统计');
  assert.ok(api.includes('shanghaiTimeText('), '时间按北京时间写，避免对不上');

  const xlsx = readHarmony('../../code/server/src/xlsx.js');
  assert.ok(xlsx.includes('export function buildXlsx('), '缺少工作簿生成器');
  assert.ok(xlsx.includes('export function zipParts('), '自己拼 zip，不引第三方依赖');
  assert.ok(xlsx.includes('deflateRawSync'), '用 node:zlib 压缩');
  assert.ok(xlsx.includes('t="inlineStr"'), '单元格用 inlineStr');
  assert.ok(xlsx.includes('state="frozen"'), '表头冻结');

  const adminUi = readHarmony('../../code/server/src/admin-ui.js');
  assert.ok(adminUi.includes('id="exportBtn"'), '后台工具栏要有导出按钮');
  assert.ok(adminUi.includes('/admin/feedback/export.xlsx?q='), '按钮调用导出接口');
  assert.ok(adminUi.includes("'x-admin-token': token"), '导出带管理员令牌');
  assert.ok(!adminUi.includes('export.xlsx?token='), '不要把令牌拼进 URL');
});

test('EXP-FEEDBACK-15 后台多选批量改状态与答复：一次请求，缺的 id 单独回报', () => {
  const api = readHarmony('../../code/server/src/api.js');
  assert.ok(api.includes("router.post('/admin/feedback/batch'"), '缺少批量处理路由');
  assert.ok(api.indexOf("'/admin/feedback/batch'") < api.indexOf("'/admin/feedback/:id'"),
    '批量路由要排在 :id 之前，否则 /batch 会被当成 id');
  assert.ok(api.includes('function feedbackPatchFromBody('), '状态与答复的校验要抽出来给单条与批量共用');
  assert.ok(api.includes('store.updateFeedback(id, patch)'), '批量逐条走同一套更新逻辑');
  assert.ok(api.includes('ids.length > 200'), '一次最多 200 条');
  assert.ok(api.includes('missing'), '找不到的 id 要单独回报，不能整批失败');

  const adminUi = readHarmony('../../code/server/src/admin-ui.js');
  assert.ok(adminUi.includes('class="pick"'), '列表项要有复选框');
  assert.ok(adminUi.includes('id="batchAll"'), '要有全选');
  assert.ok(adminUi.includes('id="batchApply"'), '要有批量应用按钮');
  assert.ok(adminUi.includes('function updateBatch('), '选中数量与按钮状态要跟着走');
  assert.ok(adminUi.includes('function applyBatch('), '缺少批量提交');
  assert.ok(adminUi.includes("'/admin/feedback/batch'"), '批量提交要打批量接口');
  assert.ok(adminUi.includes("classList.contains('pick')"), '点复选框不能顺带打开详情');

  const batchTest = readHarmony('../../code/server/test/feedback-batch.test.js');
  assert.ok(batchTest.includes("'/me/feedback'"), '要从用户侧确认状态与答复真的露出来了');
});

test('EXP-FEEDBACK-16 后台按系统筛选：鸿蒙 / 安卓，列表与导出同一套条件', () => {
  const api = readHarmony('../../code/server/src/api.js');
  assert.ok(api.includes('function feedbackPlatformFilter('), '平台值要归一化，别让两种写法各算一套');
  assert.ok(api.includes("throw badRequest('platform 只能是 harmony 或 android')"),
    '只认鸿蒙与安卓，别的值报 400 而不是悄悄忽略');
  const listRoute = api.slice(api.indexOf("router.get('/admin/feedback',"), api.indexOf("router.get('/admin/feedback/export.xlsx'"));
  assert.ok(listRoute.includes('feedbackPlatformFilter(req.query.platform)'), '列表要认 platform');
  assert.ok(listRoute.includes('store.listFeedback({ status, type, platform, q, limit, offset })'),
    '列表把平台一起交给 store 过滤');
  const exportRoute = api.slice(api.indexOf("router.get('/admin/feedback/export.xlsx'"), api.indexOf("router.post('/admin/feedback/batch'"));
  assert.ok(exportRoute.includes('feedbackPlatformFilter(req.query.platform)'), '导出要认同一套平台条件');
  assert.ok(exportRoute.includes('store.listFeedback({ status, type, platform, q, limit, offset: 0 })'),
    '导出复用列表的筛选参数');

  const store = readHarmony('../../code/server/src/store.js');
  assert.ok(store.includes('platform = null'), 'listFeedback 要接平台参数');
  assert.ok(store.includes('/harmony/i.test(String(item.platform'), '鸿蒙按大小写不敏感匹配');
  assert.ok(store.includes('/android/i.test(String(item.platform'), '安卓按大小写不敏感匹配');

  const adminUi = readHarmony('../../code/server/src/admin-ui.js');
  assert.ok(adminUi.includes('id="platform"'), '后台要有系统筛选下拉');
  assert.ok(adminUi.includes('<option value="harmony">鸿蒙</option>'));
  assert.ok(adminUi.includes('<option value="android">安卓</option>'));
  assert.ok(adminUi.includes("'&platform=' + platform"), '列表与导出都要带上平台条件');
  const platformChange = adminUi.slice(adminUi.indexOf("document.getElementById('platform').addEventListener('change'"));
  assert.ok(platformChange.slice(0, 220).includes('loadList();'),
  '切换系统就要立刻重拉列表，不用再点刷新');
});

test('EXP-FEEDBACK-17 后台的时间按北京时间显示，不直接甩 ISO', () => {
  const adminUi = readHarmony('../../code/server/src/admin-ui.js');
  assert.ok(adminUi.includes("date.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai', hour12: false })"),
  '时间要按北京时间格式化');
  assert.ok(adminUi.includes('esc(timeText(item.createdAt))'), '列表与详情都用格式化后的时间');
  assert.ok(adminUi.includes('esc(timeText(item.updatedAt))'), '更新时间同样格式化');
  assert.ok(adminUi.includes('esc(timeText(event.at))'), '处理进展的时间也要格式化');
});

test('EXP-FEEDBACK-18 我的反馈卡片底部行：箭头固定槽位、不写死行高、只一处点击', () => {
  const page = readEts('pages/FeedbackHistoryPage.ets');
  const cardStart = page.indexOf('itemCard(item: FeedbackItem)');
  const cardEnd = page.indexOf('  build() {');
  assert.ok(cardStart >= 0 && cardEnd > cardStart, '找不到 itemCard 卡片结构');
  const card = page.slice(cardStart, cardEnd);

  const detailAt = card.indexOf("Text('查看详情')");
  const arrowAt = card.indexOf("AppIcon({ name: 'chevronRight'");
  assert.ok(detailAt >= 0, '「查看详情」文案要保留');
  assert.ok(arrowAt > detailAt, '下钻箭头跟在「查看详情」之后');

  const containerAt = card.lastIndexOf('Row({ space: 8 })', detailAt);
  assert.ok(containerAt >= 0 && containerAt < detailAt, '文字与箭头在同一个 8vp 间距的容器里');
  const containerEnd = card.indexOf('constraintSize({ minWidth: 44', containerAt);
  assert.ok(containerEnd > containerAt, '点击容器至少 44×28');
  const tail = card.slice(containerAt, containerEnd + 80);

  assert.ok(tail.includes('constraintSize({ minHeight: 28 })'), '「查看详情」不能写死行高，200% 字号只增高不裁字');
  assert.ok(!tail.includes('.height('), '「查看详情」不能再写死 height');
  assert.ok(tail.includes('maxLines(1)'), '「查看详情」整行放不下时省略，不换行顶箭头');
  assert.ok(tail.includes('.width(20)'), '箭头要有常驻 20vp 槽位');
  assert.ok(tail.includes('.flexShrink(0)'), '槽位不参与压缩，长答复/两位未读数挤不到箭头');
  assert.ok(card.slice(containerEnd, containerEnd + 140).includes('.flexShrink(0)'),
    '点击容器整组不压缩：「查看详情」与箭头保持固有宽度，挤不出省略号也顶不出右缘');

  // 时间是数据：挤的时候由它折行让位，不设行数上限（截断比折行严重）。
  const timeAt = card.indexOf('Text(FeedbackLabels.time(item.createdAt))');
  assert.ok(timeAt >= 0, '底部行仍显示提交时间');
  const timeChain = card.slice(timeAt, containerAt);
  assert.ok(timeChain.includes('.layoutWeight(1)'), '时间 layoutWeight(1)，余量算给时间而不是让它被压缩');
  assert.ok(!timeChain.includes('.maxLines('), '时间不设行数上限，任何倍率都不许静默裁行');
  assert.ok(!timeChain.includes('Blank()'), '底部行不再用 Blank 让位，避免时间与点击区争抢压缩');
  assert.ok(card.includes("AppIcon({ name: 'chevronRight', iconSize: 16"), '箭头与「我的」页入口行同口径 16vp');
  assert.ok(!card.includes("chevronRight', iconSize: 18"), '箭头不应回到 18vp');
  assert.ok(card.includes('.padding(14)'), '卡片 14vp 内边距，箭头右缘与之对齐');

  const clicks = (card.match(/this\.openDetail\(item\)/g) ?? []).length;
  assert.equal(clicks, 1, '整卡只留一处 onClick，避免箭头与整卡各推一次详情');
  assert.ok(/\.onClick\(\(\) => \{\s*this\.openDetail\(item\);/.test(card), '整卡点击仍进入详情');

  const mine = readEts('pages/MinePage.ets');
  assert.ok(mine.includes("AppIcon({ name: 'chevronRight', iconSize: 16, color: Ui31.muted() })"),
  '「我的」页入口行箭头同为 16vp');
  assert.ok(mine.includes('.padding({ left: 16, right: 14 })'), '入口行右内边距 14vp，与反馈卡片同口径');
});

test('EXP-VERSION-03 客户端「我的」与反馈详情都展示当前版本', () => {
  const mine = readEts('pages/MinePage.ets');
  assert.ok(mine.includes('AppVersion.NAME'));
  assert.ok(mine.includes('AppVersion.CODE'));
  const feedback = readEts('services/FeedbackService.ets');
  assert.ok(feedback.includes("return 'v' + AppVersion.NAME + ' (' + AppVersion.CODE + ')';"));
  const detail = readEts('pages/FeedbackDetailPage.ets');
  assert.ok(detail.includes("'版本 v' + item.appVersion + ' (' + item.versionCode + ')'"));
});

test('EXP-NAME-06 领地名片：命名/改名、2–8 字校验、编年史事件', () => {
  const sheet = readEts('components/TerritorySheet.ets');
  assert.ok(sheet.includes("return (this.territory.name ?? '').length > 0 ? this.territory.name : '未命名领地';"));
  assert.ok(sheet.includes("this.territory.name.length > 0 ? '改名' : '命名'"));
  assert.ok(sheet.includes("this.error = '领地名需要 2–8 个字符';"));
  assert.ok(sheet.includes("TextInput({ text: this.draft, placeholder: '给这块地起个名字（2–8 字）' })"));
  for (const text of ['编年史', '第一次落印，成为一块领地', '整块划转，换了主人', '并入了一块更早的领地', '改名：']) {
    assert.ok(sheet.includes(text), `领地名片缺少：${text}`);
  }

  const types = readEts('common/Types.ets');
  for (const field of ['lineageId', 'name', 'renamedAt', 'revision', 'lineageEvents']) {
    assert.ok(types.includes(field), `Territory 缺少 ${field}`);
  }

  const page = readEts('pages/MapPage.ets');
  assert.ok(page.includes('private async renameTerritory(id: string, name: string): Promise<Territory>'));
  assert.ok(page.includes('return this.renameTerritory(id, name);'));
  assert.ok(readEts('services/TerritoryService.ets').includes('ApiClient.get().renameTerritory(id, name)'));
  assert.ok(readEts('services/ApiClient.ets').includes("'/territories/' + encodeURIComponent(id) + '/name'"));
});

test('EXP-REL-06 版本单一来源：version.json / Version.ets / app.json5 / 服务端一致', () => {
  const versionJson = readJson('../../version.json');
  const serverVersion = readJson('../../code/server/version.json');
  const appJson = readJson('AppScope/app.json5');
  const versionEts = readEts('common/Version.ets');
  const serverPackage = readJson('../../code/server/package.json');
  const changelog = readHarmony('../../CHANGELOG.md');

  assert.match(versionJson.versionName, /^\d+\.\d+\.\d+$/);
  assert.equal(serverVersion.versionName, versionJson.versionName);
  assert.equal(serverVersion.versionCode, versionJson.versionCode);
  assert.equal(appJson.app.versionName, versionJson.versionName);
  assert.equal(appJson.app.versionCode, versionJson.versionCode);
  assert.equal(serverPackage.version, versionJson.versionName);
  assert.ok(versionEts.includes(`NAME: string = '${versionJson.versionName}'`));
  assert.ok(versionEts.includes(`CODE: number = ${versionJson.versionCode}`));
  assert.ok(versionEts.includes(`BUILD: number = ${versionJson.buildNumber}`));
  assert.ok(changelog.includes(`## [${versionJson.versionName}]`));

  const [major, minor, patch] = versionJson.versionName.split('.').map(Number);
  assert.equal(versionJson.versionCode, major * 1000000 + minor * 1000 + patch);
});

test('EXP-P0-08 2.0 地基常量与超时/交叉校验接线', () => {
  const config = readHarmony('../../code/server/src/config.js');
  assert.ok(config.includes('FRAGMENT_MIN_M2: 1'));
  assert.ok(config.includes('MAX_CLOSURE_CANDIDATES: 64'));

  const settlement = readHarmony('../../code/server/src/settlement.js');
  assert.ok(settlement.includes('const deadlineMs = Date.now() + 8 * 1000;'));
  assert.ok(settlement.includes("'SETTLE_TIMEOUT'"));
  assert.ok(settlement.includes('revision: (territory.revision ?? 1) + 1'), '部分失去必须递增 revision');

  const speed = readHarmony('../../code/server/src/speed.js');
  assert.ok(speed.includes('crossCheckFailed'));
  assert.ok(speed.includes('point.speed > derived * 1.3'));
  assert.ok(speed.includes('crossCheckRatio > TRACK_POLICY.OUT_OF_BAND_RATIO'));
});
