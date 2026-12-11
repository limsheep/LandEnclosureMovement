import { abilityAccessCtrl, common } from '@kit.AbilityKit';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { systemShare } from '@kit.ShareKit';
import { util } from '@kit.ArkTS';
import { image } from '@kit.ImageKit';
import { componentSnapshot } from '@kit.ArkUI';
import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import BuildProfile from 'BuildProfile';
import { BattleMapStore } from './BattleMapStore';
import { Nav } from './Nav';
import { Logger } from '../utils/Logger';

const TAG: string = 'BattleBridge';
/** 战报导出与 Android/PRD 一致：1080×1440。 */
const EXPORT_WIDTH: number = 1080;
const EXPORT_HEIGHT: number = 1440;
/** 仅 debug 构建默认开启：把最后一张导出图落成 verifier 可 cat/recv 的 base64 + meta。 */
const DEBUG_DUMP_EXPORT: boolean = BuildProfile.DEBUG;
const EXPORT_DUMP_B64: string = 'battle-shot-last.b64';
const EXPORT_DUMP_META: string = 'battle-shot-last.meta.json';

/** H5 传过来的导出/保存载荷。 */
interface BattlePayload {
  dataUrl?: string;
  text?: string;
}

/** 2.5 battle Web container native bridge. */
export class BattleBridge {
  private battleJson: string = '';
  private context: common.UIAbilityContext | null = null;

  setContext(context: common.UIAbilityContext): void {
    this.context = context;
  }

  setBattle(json: string): void {
    this.battleJson = json;
  }

  getBattle(id: string): string {
    Logger.info(TAG, 'getBattle ' + id);
    return this.battleJson;
  }

  private snapshotProvider: (() => Promise<image.PixelMap>) | null = null;

  setSnapshotProvider(provider: () => Promise<image.PixelMap>): void {
    this.snapshotProvider = provider;
  }

  private lastShotPath: string = '';
  private captureJob: Promise<void> | null = null;

  /**
   * H5 同步调用：在导出瞬间按 rect 截 Web 组件，裁剪+等比缩放成 1080×1440，
   * 像素落盘后只回 @file:path。截图/裁剪/缩放都是同步 API，打包异步但 saveImage 会等待。
   */
  capturePage(_options: string): string {
    this.debugLog('capturePage start opts=' + _options);
    try {
      let rectX: number = 12;
      let rectWidth: number = 335;
      let rectHeight: number = 447;
      try {
        const rect = JSON.parse(_options) as Record<string, number>;
        rectX = Math.max(0, Math.round(Number(rect.x) || rectX));
        rectWidth = Math.max(1, Math.round(Number(rect.width) || rectWidth));
        rectHeight = Math.max(1, Math.round(Number(rect.height) || rectHeight));
      } catch (error) {
        Logger.warn(TAG, 'capturePage rect parse failed, use card default ' + JSON.stringify(error));
      }
      const snapshot = componentSnapshot.getSync('battleWeb');
      const info = snapshot.getImageInfoSync();
      const scale: number = info.size.width / 360;
      const x: number = Math.min(info.size.width - 1, Math.round(rectX * scale));
      const w: number = Math.min(info.size.width - x, Math.round(rectWidth * scale));
      const h: number = Math.min(info.size.height, Math.round(rectHeight * scale));
      snapshot.cropSync({ x: x, y: 0, size: { width: w, height: h } });
      const cropped = snapshot.getImageInfoSync();
      // 圈内底图与轮廓来自同一张快照，整体缩放不会改变两者相对位置。
      snapshot.scaleSync(EXPORT_WIDTH / cropped.size.width, EXPORT_HEIGHT / cropped.size.height);
      const scaled = snapshot.getImageInfoSync();
      if (scaled.size.width >= EXPORT_WIDTH && scaled.size.height >= EXPORT_HEIGHT) {
        snapshot.cropSync({
          x: Math.max(0, Math.round((scaled.size.width - EXPORT_WIDTH) / 2)),
          y: Math.max(0, Math.round((scaled.size.height - EXPORT_HEIGHT) / 2)),
          size: { width: EXPORT_WIDTH, height: EXPORT_HEIGHT }
        });
      }
      const finalInfo = snapshot.getImageInfoSync();
      const path: string = (this.context as common.UIAbilityContext).cacheDir + '/battle-shot-' + Date.now() + '.jpg';
      const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      const packer = image.createImagePacker();
      this.captureJob = packer.packToFile(snapshot, file.fd, { format: 'image/jpeg', quality: 65 })
        .then(async () => {
          this.lastShotPath = path;
          Logger.info(TAG, 'capturePage file ' + path);
          this.debugLog('capturePage resized ' + finalInfo.size.width.toString() + 'x' +
            finalInfo.size.height.toString() + ' ' + path);
          await this.dumpExportForVerify(file, path, finalInfo.size.width, finalInfo.size.height);
          fs.closeSync(file);
        })
        .catch((error: Error) => {
          try {
            fs.closeSync(file);
          } catch (closeError) {
            Logger.warn(TAG, 'capturePage close failed ' + JSON.stringify(closeError));
          }
          Logger.warn(TAG, 'capturePage pack failed ' + JSON.stringify(error));
          this.debugLog('capturePage pack failed ' + JSON.stringify(error));
        });
      return '@file:' + path;
    } catch (error) {
      Logger.warn(TAG, 'capturePage failed ' + JSON.stringify(error));
      this.debugLog('capturePage failed ' + JSON.stringify(error));
      return '';
    }
  }

  /** 仅 debug：把同一份 JPEG 落成 base64 与 meta，方便 verifier hdc cat 后本地解码量尺寸。 */
  private async dumpExportForVerify(file: fs.File, path: string, width: number, height: number): Promise<void> {
    if (!DEBUG_DUMP_EXPORT) {
      return;
    }
    if (AppStorage.get<boolean>('battleDumpExport') === false) {
      return;
    }
    try {
      const stat = fs.statSync(path);
      const buffer = new ArrayBuffer(stat.size);
      fs.readSync(file.fd, buffer, { offset: 0, length: stat.size });
      const base64: string = new util.Base64Helper().encodeToStringSync(new Uint8Array(buffer));
      const cacheDir: string = (this.context as common.UIAbilityContext).cacheDir;
      const b64File = fs.openSync(cacheDir + '/' + EXPORT_DUMP_B64,
        fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      fs.writeSync(b64File.fd, base64);
      fs.closeSync(b64File);
      const sha256: string = await this.sha256Hex(buffer);
      const meta: string = JSON.stringify({
        width: width,
        height: height,
        bytes: stat.size,
        sha256: sha256,
        format: 'jpeg',
        quality: 65
      });
      const metaFile = fs.openSync(cacheDir + '/' + EXPORT_DUMP_META,
        fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      fs.writeSync(metaFile.fd, meta);
      fs.closeSync(metaFile);
      Logger.info(TAG, 'capturePage dump ' + EXPORT_DUMP_META + ' ' + meta);
      this.debugLog('capturePage dump ' + EXPORT_DUMP_B64 + ' bytes=' + stat.size.toString() +
        ' sha256=' + sha256);
    } catch (error) {
      Logger.warn(TAG, 'capturePage dump failed ' + JSON.stringify(error));
    }
  }

  private async sha256Hex(buffer: ArrayBuffer): Promise<string> {
    const md = cryptoFramework.createMd('SHA256');
    await md.update({ data: new Uint8Array(buffer) });
    const digest = await md.digest();
    let hex: string = '';
    for (let i = 0; i < digest.data.length; i++) {
      hex += digest.data[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  /** 页面就绪/底图更新后先在原生侧截好图，保存时 capturePage 只回短路径。 */
  async precapture(): Promise<void> {
    try {
      await this.captureToCache('');
    } catch (error) {
      Logger.warn(TAG, 'precapture failed ' + JSON.stringify(error));
    }
  }

  async captureToCache(_options: string): Promise<string> {
    this.debugLog('capturePage start opts=' + _options);
    Logger.info(TAG, 'capturePage start');
    // 页面侧用 UIContext.getComponentSnapshot() 取 Web 组件；全局 componentSnapshot 在部分版本不稳定。
    const snapshot = this.snapshotProvider !== null
      ? await this.snapshotProvider()
      : await componentSnapshot.get('battleWeb');
    this.debugLog('capturePage snapshot ' + (snapshot === null ? 'null' : snapshot.getImageInfoSync().size.width.toString()));
    const info = snapshot.getImageInfoSync();
    // H5 设计视口宽 360，导出前已 scrollIntoView，卡面从视口顶部开始。
    let rectWidth: number = 0;
    let rectHeight: number = 0;
    let rectX: number = 0;
    try {
      const rect = JSON.parse(_options) as Record<string, number>;
      rectWidth = Math.round(Number(rect.width) || 0);
      rectHeight = Math.round(Number(rect.height) || 0);
      rectX = Math.round(Number(rect.x) || 0);
    } catch (error) {
      Logger.warn(TAG, 'capturePage rect parse failed ' + JSON.stringify(error));
    }
    const scale: number = info.size.width / 360;
    if (rectWidth > 0 && rectHeight > 0) {
      const x: number = Math.max(0, Math.min(info.size.width - 1, Math.round(rectX * scale)));
      const y: number = 0;
      const w: number = Math.min(info.size.width - x, Math.round(rectWidth * scale));
      const h: number = Math.min(info.size.height, Math.round(rectHeight * scale));
      if (w > 0 && h > 0) {
        try {
          await snapshot.crop({ x: x, y: y, size: { width: w, height: h } });
        } catch (error) {
          Logger.warn(TAG, 'capturePage crop failed, keep full page ' + JSON.stringify(error));
        }
      }
    }
    const cropped = snapshot.getImageInfoSync();
    if (cropped.size.width > 600) {
      try {
        const ratio: number = 600 / cropped.size.width;
        await snapshot.scale(ratio, ratio);
      } catch (error) {
        Logger.warn(TAG, 'capturePage scale failed, keep full size ' + JSON.stringify(error));
      }
    }
    const packer = image.createImagePacker();
    const buffer: ArrayBuffer = await packer.packing(snapshot, { format: 'image/jpeg', quality: 65 });
    // 大字符串不过桥：像素直接落缓存文件，H5 只拿路径给 saveImage/shareImage。
    if (!this.context) {
      throw new Error('context missing');
    }
    const path: string = this.context.cacheDir + '/battle-shot-' + Date.now() + '.jpg';
    const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
    fs.writeSync(file.fd, buffer);
    fs.closeSync(file);
    this.lastShotPath = path;
    Logger.info(TAG, 'capturePage file ' + path);
    this.debugLog('capturePage file ' + path + ' bytes=' + buffer.byteLength.toString());
    return '@file:' + path;
  }

  /** capturePage 返回的本地文件路径；兼容旧版 dataUrl，并对截断串快速失败。 */
  private async resolveImagePath(payload: string): Promise<string> {
    const dataUrl: string = this.parsePayload(payload).dataUrl ?? '';
    if (dataUrl.startsWith('@file:')) {
      return dataUrl.substring('@file:'.length);
    }
    if (dataUrl.startsWith('/data/')) {
      return dataUrl;
    }
    if (dataUrl.startsWith('data:')) {
      const comma: number = dataUrl.indexOf(',');
      const base64: string = comma >= 0 ? dataUrl.substring(comma + 1) : '';
      if (base64.length === 0 || base64.length % 4 !== 0) {
        throw new Error('EXPORT_TRUNCATED');
      }
    }
    return this.writeTempPng(dataUrl);
  }
  /** 地图页截图后调用：把 PixelMap 编码成 H5 可直接用的 JSON 串，避免异步桥回传被截断。 */
  async prepareMap(): Promise<void> {
    const capture = BattleMapStore.read();
    if (capture === null || capture.image === null) {
      Logger.info(TAG, 'prepareMap empty');
      return;
    }
    const packer = image.createImagePacker();
    const info = capture.image.getImageInfoSync();
    let width: number = capture.width > 0 ? capture.width : info.size.width;
    let height: number = capture.height > 0 ? capture.height : info.size.height;
    // 600 宽 JPEG q50 约 40KB；异步桥 >100KB 会截断，同步桥也不宜传大串。
    if (width > 600) {
      const ratio: number = 600 / width;
      try {
        await capture.image.scale(ratio, ratio);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      } catch (error) {
        Logger.warn(TAG, 'prepareMap scale failed, keep original ' + JSON.stringify(error));
      }
    }
    const buffer: ArrayBuffer = await packer.packing(capture.image, { format: 'image/jpeg', quality: 50 });
    const base64: string = new util.Base64Helper().encodeToStringSync(new Uint8Array(buffer));
    capture.width = width;
    capture.height = height;
    capture.payload = JSON.stringify({
      dataUrl: 'data:image/jpeg;base64,' + base64,
      points: capture.points,
      width: width,
      height: height
    });
    Logger.info(TAG, 'prepareMap ok points=' + capture.points.length.toString() +
      ' size=' + width.toString() + 'x' + height.toString() + ' bytes=' + base64.length.toString());
  }

  /** 同步方法：H5 await 一个字符串也能拿到值，避免 asyncMethodList 的回传限制。 */
  getMap(id: string): string {
    const capture = BattleMapStore.read();
    if (capture === null || capture.payload.length === 0) {
      Logger.info(TAG, 'getMap empty ' + id);
      this.debugLog('getMap empty ' + id);
      return '{}';
    }
    Logger.info(TAG, 'getMap ok points=' + capture.points.length.toString() +
      ' size=' + capture.width.toString() + 'x' + capture.height.toString());
    this.debugLog('getMap ok points=' + capture.points.length.toString() +
      ' size=' + capture.width.toString() + 'x' + capture.height.toString());
    return capture.payload;
  }
  back(): void {
    Nav.pop();
  }

  track(event: string, props: string): void {
    Logger.info(TAG, 'track ' + event + ' ' + props);
    this.debugLog('track ' + event + ' ' + props);
  }

  /** 战报底图联调：日志会被地图 SDK 冲掉，关键结果另写 cache 文件。 */
  private debugLog(line: string): void {
    if (!this.context) {
      return;
    }
    try {
      const path: string = this.context.cacheDir + '/battle_map_debug.log';
      const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.APPEND);
      fs.writeSync(file.fd, Date.now().toString() + ' ' + line + '\n');
      fs.closeSync(file);
    } catch (error) {
      Logger.warn(TAG, 'debugLog failed ' + JSON.stringify(error));
    }
  }

  /** 桥暴露探测结果落到 cache 文件，便于真机取证。 */
  public logProxyProbe(line: string): void {
    this.debugLog('proxy ' + line);
  }

  private async writeTempPng(dataUrl: string): Promise<string> {
    if (!this.context) {
      throw new Error('context missing');
    }
    const comma: number = dataUrl.indexOf(',');
    const base64: string = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
    const bytes: Uint8Array = new util.Base64Helper().decodeSync(base64);
    const path: string = this.context.cacheDir + '/battle-' + Date.now() + '.png';
    const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
    fs.writeSync(file.fd, bytes.buffer as ArrayBuffer);
    fs.closeSync(file);
    return path;
  }

  /** H5 现在统一传 JSON 字符串；旧版直接传 dataUrl 也兼容。 */
  private parsePayload(payload: string): BattlePayload {
    const text: string = payload === undefined || payload === null ? '' : payload;
    if (text.startsWith('{')) {
      try {
        return JSON.parse(text) as BattlePayload;
      } catch (error) {
        Logger.warn(TAG, 'payload parse failed ' + JSON.stringify(error));
      }
    }
    return { dataUrl: text, text: '' };
  }

  async saveImage(payload: string): Promise<string> {
    if (this.captureJob !== null) {
      try {
        await this.captureJob;
      } catch (error) {
        Logger.warn(TAG, 'saveImage wait capture failed ' + JSON.stringify(error));
      }
    }
    const path: string = await this.resolveImagePath(payload);
    Logger.info(TAG, 'saveImage start path=' + path);
    try {
      const isJpeg: boolean = path.endsWith('.jpg') || path.endsWith('.jpeg');
      const helper = photoAccessHelper.getPhotoAccessHelper(this.context!);
      const config: photoAccessHelper.PhotoCreationConfig = {
        title: '战报_' + Date.now(),
        fileNameExtension: isJpeg ? 'jpg' : 'png',
        photoType: photoAccessHelper.PhotoType.IMAGE,
        subtype: photoAccessHelper.PhotoSubtype.DEFAULT
      };
      const uris: string[] = await helper.showAssetsCreationDialog([path], [config]);
      if (uris === undefined || uris.length === 0) {
        throw new Error('没有保存到相册');
      }
      const source = fs.openSync(path, fs.OpenMode.READ_ONLY);
      const target = fs.openSync(uris[0], fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      fs.copyFileSync(source.fd, target.fd);
      fs.closeSync(source);
      fs.closeSync(target);
      Logger.info(TAG, 'saveImage ok ' + uris[0]);
      return '已保存到相册';
    } catch (error) {
      Logger.error(TAG, 'saveImage failed ' + JSON.stringify(error));
      const message: string = error instanceof Error ? error.message : JSON.stringify(error);
      throw new Error(message);
    }
  }

  async shareImage(payload: string): Promise<string> {
    try {
      if (this.captureJob !== null) {
        try {
          await this.captureJob;
        } catch (error) {
          Logger.warn(TAG, 'shareImage wait capture failed ' + JSON.stringify(error));
        }
      }
      const parsed: BattlePayload = this.parsePayload(payload);
      const text: string = parsed.text ?? '';
      const path: string = await this.resolveImagePath(payload);
      Logger.info(TAG, 'shareImage file ' + path);
      const isJpeg: boolean = path.endsWith('.jpg') || path.endsWith('.jpeg');
      const record: systemShare.SharedRecord = {
        utd: isJpeg ? 'general.jpg' : 'general.png',
        uri: fileUri.getUriFromPath(path),
        title: '圈地运动 · 战报',
        description: text === undefined || text.length === 0 ? '战报' : text
      };
      const data = new systemShare.SharedData(record);
      Logger.info(TAG, 'shareImage show begin');
      const controller = new systemShare.ShareController(data);
      await Promise.race<void>([
        controller.show(this.context!, {
          previewMode: systemShare.SharePreviewMode.DEFAULT,
          selectionMode: systemShare.SelectionMode.SINGLE
        }),
        new Promise<void>((_resolve, reject) => {
          setTimeout(() => {
            Logger.error(TAG, 'shareImage show timeout');
            reject(new Error('SHARE_SHOW_TIMEOUT'));
          }, 6000);
        })
      ]);
      Logger.info(TAG, 'shareImage ok');
      return 'ok';
    } catch (error) {
      Logger.error(TAG, 'shareImage failed ' + JSON.stringify(error));
      const message: string = error instanceof Error ? error.message : JSON.stringify(error);
      throw new Error(message);
    }
  }
}