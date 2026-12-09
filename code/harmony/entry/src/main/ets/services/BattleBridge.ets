import { abilityAccessCtrl, common } from '@kit.AbilityKit';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { systemShare } from '@kit.ShareKit';
import { util } from '@kit.ArkTS';
import { image } from '@kit.ImageKit';
import { componentSnapshot } from '@kit.ArkUI';
import { BattleMapStore } from './BattleMapStore';
import { Nav } from './Nav';
import { Logger } from '../utils/Logger';

const TAG: string = 'BattleBridge';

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

  async capturePage(_options: string): Promise<string> {
    Logger.info(TAG, 'capturePage start');
    const snapshot = await componentSnapshot.get('battleWeb');
    const packer = image.createImagePacker();
    const buffer: ArrayBuffer = await packer.packing(snapshot, { format: 'image/png', quality: 100 });
    const base64: string = new util.Base64Helper().encodeToStringSync(new Uint8Array(buffer));
    Logger.info(TAG, 'capturePage ok ' + base64.length);
    return 'data:image/png;base64,' + base64;
  }
  async getMap(id: string): Promise<string> {
    const capture = BattleMapStore.read();
    if (capture === null || capture.image === null) {
      return '{}';
    }
    const packer = image.createImagePacker();
    const buffer: ArrayBuffer = await packer.packing(capture.image, { format: 'image/png', quality: 100 });
    const base64: string = new util.Base64Helper().encodeToStringSync(new Uint8Array(buffer));
    return JSON.stringify({ dataUrl: 'data:image/png;base64,' + base64 });
  }
  back(): void {
    Nav.pop();
  }

  track(event: string, props: string): void {
    Logger.info(TAG, 'track ' + event + ' ' + props);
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
    const dataUrl: string = this.parsePayload(payload).dataUrl ?? '';
    Logger.info(TAG, 'saveImage start ' + dataUrl.length);
    const path: string = await this.writeTempPng(dataUrl);
    try {
      // 直接进相册：DocumentViewPicker 返回的是 URI，不能当路径给 copyFileSync，
      // 之前就是这一步静默失败，用户以为「保存了但图库里没有」。
      const helper = photoAccessHelper.getPhotoAccessHelper(this.context!);
      const config: photoAccessHelper.PhotoCreationConfig = {
        title: '战报_' + Date.now(),
        fileNameExtension: 'png',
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
      const parsed: BattlePayload = this.parsePayload(payload);
      const dataUrl: string = parsed.dataUrl ?? '';
      const text: string = parsed.text ?? '';
      Logger.info(TAG, 'shareImage payload bytes=' + dataUrl.length);
      const path: string = await this.writeTempPng(dataUrl);
      Logger.info(TAG, 'shareImage temp file ' + path);
      const record: systemShare.SharedRecord = {
        utd: 'general.png',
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