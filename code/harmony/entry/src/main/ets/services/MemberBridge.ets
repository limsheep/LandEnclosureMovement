import { webview } from '@kit.ArkWeb';
import { AppError, Logger } from '../utils/Logger';
import { ApiClient } from './ApiClient';
import { AppConfig } from './Config';
import { Nav } from './Nav';

const TAG: string = 'MemberBridge';

class BridgeErrorInfo {
  code: string = '';
  message: string = '';

  constructor(code: string, message: string) {
    this.code = code;
    this.message = message;
  }
}

class BridgeErrorResult {
  ok: boolean = false;
  error: BridgeErrorInfo;

  constructor(error: BridgeErrorInfo) {
    this.error = error;
  }
}

/**
 * H5 会员中心的原生桥：H5 只拿服务端原始 JSON，原生不重复定义会员模型。
 * 采用 requestId + window.H5ProResolve 回调，避免在 Web 代理里返回未完成的 Promise。
 */
export class MemberBridge {
  private controller: webview.WebviewController;

  constructor(controller: webview.WebviewController) {
    this.controller = controller;
  }

  /** javaScriptProxy 注入的方法；立即返回 pending，结果走 H5ProResolve。 */
  call(requestId: string, method: string, argsJson: string): string {
    Logger.info(TAG, 'call ' + requestId + ' ' + method);
    this.dispatch(requestId, method, argsJson);
    return '{"pending":true}';
  }

  private dispatch(requestId: string, method: string, argsJson: string): void {
    const run = async (): Promise<void> => {
      try {
        const data: string = await this.handle(method, argsJson);
        this.resolve(requestId, '{"ok":true,"data":' + data + '}');
      } catch (error) {
        const message: string = error instanceof AppError ? error.message : '会员服务暂时不可用';
        const code: string = error instanceof AppError ? error.code : 'INTERNAL';
        Logger.warn(TAG, method + ' failed ' + code + ': ' + message);
        const payload: BridgeErrorResult = new BridgeErrorResult(new BridgeErrorInfo(code, message));
        this.resolve(requestId, JSON.stringify(payload));
      }
    };
    run();
  }

  private async handle(method: string, argsJson: string): Promise<string> {
    const api: ApiClient = ApiClient.get();
    if (method === 'member.get' || method === 'entitlement.get') {
      const raw: string = await api.memberGet('/member');
      return raw;
    }
    if (method === 'ink.get') {
      return await api.memberGet('/member/ink');
    }
    if (method === 'ink.claim') {
      return await api.memberPost('/member/ink/claim', argsJson);
    }
    if (method === 'ink.redeem') {
      return await api.memberPost('/member/ink/redeem', argsJson);
    }
    if (method === 'subscription.cancel') {
      return await api.memberPost('/member/subscription/cancel', '{}');
    }
    if (method === 'subscription.resume') {
      return await api.memberPost('/member/subscription/resume', '{}');
    }
    if (method === 'member.orders') {
      return await api.memberGet('/member/orders');
    }
    if (method === 'nav.back') {
      Nav.pop();
      return '{}';
    }
    if (method === 'purchase.start') {
      // 3.0 鸿蒙先验证 H5 容器与会员域；IAP 商品配置完成后再接 purchase.start。
      if (AppConfig.DEV_PAYMENT) {
        const body: string = argsJson || '{}';
        return await api.memberPost('/member/dev/activate', body);
      }
      throw new AppError('IAP_UNAVAILABLE', '华为 IAP 尚未配置，请稍后再试');
    }
    throw new AppError('METHOD_NOT_FOUND', 'H5 调用了未实现的桥方法：' + method);
  }

  private resolve(requestId: string, payload: string): void {
    const script: string = 'window.H5ProResolve(' + JSON.stringify(requestId) + ',' + JSON.stringify(payload) + ')';
    this.controller.runJavaScript(script).catch((error: Object) => {
      Logger.warn(TAG, 'resolve failed ' + JSON.stringify(error));
    });
  }
}
