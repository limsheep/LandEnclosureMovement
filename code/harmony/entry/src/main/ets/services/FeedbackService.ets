import { deviceInfo } from '@kit.BasicServicesKit';
import { AppVersion } from '../common/Version';
import { AppError, Logger } from '../utils/Logger';
import { ApiClient } from './ApiClient';
import { FeedbackCreated, FeedbackDetail, FeedbackItem } from './ApiModels';

const TAG: string = 'FeedbackService';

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
    includeLogs: boolean): Promise<FeedbackCreated> {
    const trimmed = content.trim();
    if (trimmed.length < 5 || trimmed.length > 2000) {
      throw new AppError('INVALID_FEEDBACK', '反馈内容需要 5–2000 个字符');
    }
    const contactText = contact.trim();
    if (contactText.length > 200) {
      throw new AppError('INVALID_CONTACT', '联系方式不能超过 200 个字符');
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
        logs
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
