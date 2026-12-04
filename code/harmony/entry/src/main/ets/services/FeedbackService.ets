import { deviceInfo } from '@kit.BasicServicesKit';
import { image } from '@kit.ImageKit';
import { util } from '@kit.ArkTS';
import { fileIo as fs } from '@kit.CoreFileKit';
import { AppVersion } from '../common/Version';
import { AppError, Logger } from '../utils/Logger';
import { ApiClient, FeedbackImageBody } from './ApiClient';
import { FeedbackCreated, FeedbackDetail, FeedbackItem } from './ApiModels';

const TAG: string = 'FeedbackService';
/** 反馈截图压到长边 1280、JPEG 80，单张通常 100–300 KB。 */
const MAX_IMAGE_SIDE: number = 1280;
const IMAGE_QUALITY: number = 80;

/** 待上传的截图：本地 URI 用于预览，data 是压缩后的 base64。 */
export class FeedbackImageDraft {
  uri: string = '';
  data: string = '';
  mimeType: string = 'image/jpeg';
}

export class FeedbackService {
  private static instance: FeedbackService | null = null;

  static get(): FeedbackService {
    if (FeedbackService.instance === null) {
      FeedbackService.instance = new FeedbackService();
    }
    return FeedbackService.instance;
  }

  versionLabel(): string {
    return 'v' + AppVersion.NAME + ' (' + AppVersion.CODE + ')';
  }

  deviceLabel(): string {
    const model = deviceInfo.productModel.length > 0
      ? deviceInfo.productModel
      : deviceInfo.marketName;
    return model + ' · ' + deviceInfo.osFullName;
  }

  /** 反馈页展示“将附带多少行日志”。 */
  logLineCount(): number {
    return Logger.count();
  }

  logPreview(): string {
    return Logger.snapshot();
  }

  /**
   * 把相册里的一张图压成 JPEG（长边 ≤1280）并转 base64。
   * 直接传原图会有几 MB，JSON 请求体和服务器都会吃不消。
   */
  async encodeScreenshot(uri: string): Promise<FeedbackImageDraft> {
    const draft = new FeedbackImageDraft();
    draft.uri = uri;
    const file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
    let source: image.ImageSource | null = null;
    let pixel: image.PixelMap | null = null;
    let packer: image.ImagePacker | null = null;
    try {
      source = image.createImageSource(file.fd);
      const info = await source.getImageInfo();
      const width = info.size.width;
      const height = info.size.height;
      const longest = Math.max(width, height);
      const scale = longest > MAX_IMAGE_SIDE ? MAX_IMAGE_SIDE / longest : 1;
      const options: image.DecodingOptions = {
        desiredSize: {
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale))
        }
      };
      pixel = await source.createPixelMap(options);
      packer = image.createImagePacker();
      const packing: image.PackingOption = {
        format: 'image/jpeg',
        quality: IMAGE_QUALITY
      };
      const buffer = await packer.packing(pixel, packing);
      draft.data = new util.Base64Helper().encodeToStringSync(new Uint8Array(buffer));
      draft.mimeType = 'image/jpeg';
      return draft;
    } catch (error) {
      Logger.warn(TAG, 'encodeScreenshot failed ' + JSON.stringify(error));
      throw new AppError('INVALID_IMAGES', '这张图片读不出来，换一张试试');
    } finally {
      if (packer !== null) {
        try {
          packer.release();
        } catch (error) {
          Logger.warn(TAG, 'packer release failed');
        }
      }
      if (pixel !== null) {
        try {
          pixel.release();
        } catch (error) {
          Logger.warn(TAG, 'pixel release failed');
        }
      }
      if (source !== null) {
        try {
          source.release();
        } catch (error) {
          Logger.warn(TAG, 'source release failed');
        }
      }
      try {
        fs.closeSync(file.fd);
      } catch (error) {
        Logger.warn(TAG, 'image file close failed');
      }
    }
  }

  async history(): Promise<FeedbackItem[]> {
    try {
      return await ApiClient.get().myFeedback();
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('NETWORK', '网络不可用，暂时看不到反馈');
    }
  }

  async detail(id: string): Promise<FeedbackDetail> {
    try {
      return await ApiClient.get().feedbackDetail(id);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('NETWORK', '网络不可用，暂时看不到反馈');
    }
  }

  async submit(type: string, category: string, content: string, contact: string,
    includeLogs: boolean, images: FeedbackImageDraft[] = []): Promise<FeedbackCreated> {
    const trimmed = content.trim();
    if (trimmed.length < 5 || trimmed.length > 2000) {
      throw new AppError('INVALID_FEEDBACK', '反馈内容需要 5–2000 个字符');
    }
    const contactText = contact.trim();
    if (contactText.length > 200) {
      throw new AppError('INVALID_CONTACT', '联系方式不能超过 200 个字符');
    }
    if (images.length > 3) {
      throw new AppError('INVALID_IMAGES', '截图最多 3 张');
    }
    const payload: FeedbackImageBody[] = [];
    for (const draft of images) {
      if (draft.data.length === 0) {
        continue;
      }
      const body = new FeedbackImageBody();
      body.data = draft.data;
      body.mimeType = draft.mimeType;
      payload.push(body);
    }
    const model = deviceInfo.productModel.length > 0
      ? deviceInfo.productModel
      : deviceInfo.marketName;
    const osVersion = deviceInfo.osFullName + ' / API ' + deviceInfo.sdkApiVersion;
    let logs = includeLogs ? Logger.snapshot() : '';
    // 服务端上限 64 KB；保留最近日志，避免长错误 JSON 把整条反馈顶成 400。
    if (logs.length > 60000) {
      logs = logs.slice(logs.length - 60000);
    }
    try {
      return await ApiClient.get().submitFeedback(
        type,
        category,
        trimmed,
        contactText,
        AppVersion.NAME,
        AppVersion.CODE,
        'HarmonyOS',
        model,
        osVersion,
        logs,
        payload
      );
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      Logger.warn(TAG, 'submit failed ' + JSON.stringify(error));
      throw new AppError('NETWORK', '网络不可用，反馈没有提交');
    }
  }
}
