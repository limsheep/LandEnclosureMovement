/**
 * 短震动封装（UX 第 9 节）。
 *
 * 只有三个时机震动：进入闭合阈值、自动暂停、结算发放成功（未发放不震）。
 * 设备不支持、未授予 VIBRATE、系统关闭触感反馈时静默失败，绝不影响记录或结算。
 */

import { vibrator } from '@kit.SensorServiceKit';
import { Logger } from '../utils/Logger';

const TAG: string = 'Haptics';

export class Haptics {
  /** 进入闭合阈值（UX：进入闭合阈值时短震动一次）。 */
  static closeReady(): void {
    Haptics.buzz(40);
  }

  /** 自动暂停（UX 5.3：自动暂停触发一次短震动）。 */
  static autoPause(): void {
    Haptics.buzz(60);
  }

  /** 结算发放成功（UX 9：未发放不震动）。 */
  static granted(): void {
    Haptics.buzz(80);
  }

  private static buzz(durationMs: number): void {
    if (AppStorage.get<boolean>('settings.haptics') === false) {
      return;
    }
    try {
      vibrator.startVibration({
        type: 'time',
        duration: durationMs
      }, {
        id: 0,
        usage: 'notification'
      }).catch((error: Error) => {
        Logger.warn(TAG, 'vibration rejected ' + JSON.stringify(error));
      });
    } catch (error) {
      Logger.warn(TAG, 'vibration unavailable ' + JSON.stringify(error));
    }
  }
}
