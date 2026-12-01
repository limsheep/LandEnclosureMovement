import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN: number = 0x1201;

export class Logger {
  static info(tag: string, message: string): void {
    hilog.info(DOMAIN, 'LandEnclosure', '%{public}s %{public}s', '[' + tag + ']', message);
  }

  static warn(tag: string, message: string): void {
    hilog.warn(DOMAIN, 'LandEnclosure', '%{public}s %{public}s', '[' + tag + ']', message);
  }

  static error(tag: string, message: string): void {
    hilog.error(DOMAIN, 'LandEnclosure', '%{public}s %{public}s', '[' + tag + ']', message);
  }
}

/** 业务错误：携带稳定错误码，页面直接展示 message。 */
export class AppError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
