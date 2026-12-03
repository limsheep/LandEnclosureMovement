import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN: number = 0x1201;
const MAX_LOG_LINES: number = 400;
const MAX_LINE_CHARS: number = 1200;

class LogLine {
  time: string = '';
  level: string = '';
  tag: string = '';
  message: string = '';
}

export class Logger {
  private static lines: LogLine[] = [];

  private static record(level: string, tag: string, message: string): void {
    const line = new LogLine();
    line.time = new Date().toISOString();
    line.level = level;
    line.tag = tag;
    line.message = message.length > MAX_LINE_CHARS
      ? message.substring(0, MAX_LINE_CHARS) + '…'
      : message;
    Logger.lines.push(line);
    if (Logger.lines.length > MAX_LOG_LINES) {
      Logger.lines.splice(0, Logger.lines.length - MAX_LOG_LINES);
    }
  }

  static info(tag: string, message: string): void {
    Logger.record('I', tag, message);
    hilog.info(DOMAIN, 'LandEnclosure', '%{public}s %{public}s', '[' + tag + ']', message);
  }

  static warn(tag: string, message: string): void {
    Logger.record('W', tag, message);
    hilog.warn(DOMAIN, 'LandEnclosure', '%{public}s %{public}s', '[' + tag + ']', message);
  }

  static error(tag: string, message: string): void {
    Logger.record('E', tag, message);
    hilog.error(DOMAIN, 'LandEnclosure', '%{public}s %{public}s', '[' + tag + ']', message);
  }

  /** 反馈附件用：最近日志按时间正序拼接，并脱敏 token / secret / 授权码。 */
  static snapshot(): string {
    const out: string[] = [];
    for (const line of Logger.lines) {
      out.push(line.time + ' ' + line.level + '/' + line.tag + ' ' + line.message);
    }
    return Logger.sanitize(out.join('\n'));
  }

  static clear(): void {
    Logger.lines = [];
  }

  private static sanitize(text: string): string {
    if (text.length === 0) {
      return '';
    }
    let out = text;
    // JS RegExp 不支持内联 (?i)，必须用 flags；否则 snapshot() 会直接抛异常。
    const patterns: string[] = [
      '(Bearer\\s+)[A-Za-z0-9._~+/-]+=*',
      '("?(?:access_token|id_token|authorizationCode|client_secret|token)"?\\s*[:=]\\s*"?)[^",\\s}]+',
      '(authorization\\s*[:=]\\s*)[^,\\s}]+'
    ];
    for (const pattern of patterns) {
      const re = new RegExp(pattern, 'gi');
      out = out.replace(re, '$1***');
    }
    return out;
  }

  static count(): number {
    return Logger.lines.length;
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
