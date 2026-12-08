import { webview } from '@kit.ArkWeb';
import { MemberBridge } from '../services/MemberBridge';
import { ThemeService } from '../services/ThemeService';
import { Logger } from '../utils/Logger';

const TAG: string = 'MemberPage';

/**
 * 3.0 会员中心 H5Pro 容器。
 *
 * H5 负责全部会员界面（作品/权益/墨水/兑换/订阅），原生只提供：
 * 登录态 HTTP、IAP 入口、返回导航和安全区。这样鸿蒙与安卓共用一套会员 UI。
 */
@Component
export struct MemberPage {
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: MemberBridge = new MemberBridge(this.controller);

  build() {
    NavDestination() {
      Column() {
        Web({
          src: $rawfile('member/index.html'),
          controller: this.controller
        })
          .javaScriptAccess(true)
          .domStorageAccess(true)
          .fileAccess(true)
          .javaScriptProxy({
            object: this.bridge,
            name: 'H5ProNative',
            methodList: ['call'],
            controller: this.controller
          })
          .onConsole((event: OnConsoleEvent) => {
            Logger.info(TAG, 'console ' + event.message.getMessage());
            return false;
          })
          .onPageEnd((event) => {
            Logger.info(TAG, 'page end ' + event.url);
          })
          .backgroundColor('#10120F')
          .width('100%')
          .height('100%')
      }
      .width('100%')
      .height('100%')
      .backgroundColor(ThemeService.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
