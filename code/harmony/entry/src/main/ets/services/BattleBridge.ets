import { abilityAccessCtrl, common } from '@kit.AbilityKit';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { systemShare } from '@kit.ShareKit';
import { util } from '@kit.ArkTS';
import { Nav } from './Nav';
import { Logger } from '../utils/Logger';

const TAG: string = 'BattleBridge';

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
    fs.writeSync(file.fd, bytes);
    fs.closeSync(file);
    return path;
  }

  async saveImage(dataUrl: string): Promise<string> {
    const path: string = await this.writeTempPng(dataUrl);
    try {
      const atManager = abilityAccessCtrl.createAtManager();
      const grant = await atManager.requestPermissionsFromUser(this.context!, ['ohos.permission.WRITE_IMAGEVIDEO']);
      if (grant.authResults[0] !== 0) {
        throw new Error('未获得相册权限');
      }
      const helper = photoAccessHelper.getPhotoAccessHelper(this.context!);
      const uri: string = await helper.createAsset(
        photoAccessHelper.PhotoType.IMAGE,
        'png',
        { title: '战报_' + Date.now() } as photoAccessHelper.CreateOptions
      );
      fs.copyFileSync(path, uri);
      Logger.info(TAG, 'saveImage ok ' + uri);
      return uri;
    } catch (error) {
      Logger.error(TAG, 'saveImage failed ' + JSON.stringify(error));
      const message: string = error instanceof Error ? error.message : JSON.stringify(error);
      throw new Error(message);
    }
  }

  async shareImage(dataUrl: string, text: string): Promise<string> {
    const path: string = await this.writeTempPng(dataUrl);
    const record: systemShare.SharedRecord = {
      utd: 'general.png',
      uri: fileUri.getUriFromPath(path),
      title: '圈地运动 · 战报',
      description: text
    };
    const data = new systemShare.SharedData(record);
    const controller = new systemShare.ShareController(data);
    await controller.show(this.context!, {
      previewMode: systemShare.SharePreviewMode.DEFAULT,
      selectionMode: systemShare.SelectionMode.SINGLE
    });
    Logger.info(TAG, 'shareImage ok');
    return 'ok';
  }
}