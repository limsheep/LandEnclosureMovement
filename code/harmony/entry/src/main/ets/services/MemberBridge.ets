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
      // 2.5 先取消会员校验，默认进入会员态；3.0 微信支付上线后改回服务端权益。
      return this.localMember();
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

  private localMember(): string {
    Logger.info(TAG, '2.5 local member');
    const now: number = Date.now();
    const day: number = 86400000;
    const started: string = new Date(now).toISOString();
    const expires: string = new Date(now + 365 * day).toISOString();
    return '{"user":{"id":"local","nickname":"圈地运动用户","shortCode":"2.5","avatarUrl":null},' +
      '"entitlement":{"state":"active","plan":"monthly","source":"2.5","isMember":true,' +
      '"startedAt":"' + started + '","expiresAt":"' + expires + '","daysLeft":365,"autoRenew":false,' +
      '"features":[{"id":"lightmap","title":"每月 1 张 4K 城市灯光图","free":"月度预览，带水印","member":"每月 1 张，4K，去水印"},' +
      '{"id":"weekly","title":"创意周报","free":"只能看最近 1 期","member":"每周 1 份，可回看"},' +
      '{"id":"monthly","title":"创意月报","free":"不可生成","member":"每月 1 份，可导出"},' +
      '{"id":"quarterly","title":"创意季报","free":"不可生成","member":"每季 1 份，可打印"},' +
      '{"id":"atlas","title":"年度地图册","free":"不可生成","member":"每年 1 本，年付赠印刷"},' +
      '{"id":"history","title":"历史作品留存","free":"只保留最近 30 天","member":"到期后仍可读 12 个月"},' +
      '{"id":"honor","title":"会员徽章与年度编号","free":"无","member":"年度编号，不交易"},' +
      '{"id":"extra","title":"墨水额外生成","free":"不可用","member":"60 墨水/张，每月 1 次"},' +
      '{"id":"early","title":"新功能优先体验","free":"无","member":"灰度优先，不承诺独占"}],' +
      '"signature":"local","version":1},' +
      '"ink":{"balance":0,"expiringSoon":0,"lots":[],"tasks":[],"catalog":[]},"works":[],"orders":[]}';
  }
  private resolve(requestId: string, payload: string): void {
    const script: string = 'window.H5ProResolve(' + JSON.stringify(requestId) + ',' + JSON.stringify(payload) + ')';
    this.controller.runJavaScript(script).catch((error: Object) => {
      Logger.warn(TAG, 'resolve failed ' + JSON.stringify(error));
    });
  }
}
