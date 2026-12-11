import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { BattleBridge } from '../services/BattleBridge';
import { ThemeService } from '../services/ThemeService';
import { Territory } from '../common/Types';
import { TerritoryService } from '../services/TerritoryService';
import { Logger } from '../utils/Logger';
import { Nav } from '../services/Nav';
import { FontSize } from '../common/Theme';

const TAG: string = 'BattleReportPage';

/**
 * 2.5 战报 Web 容器。
 * 战报视觉由 code/h5/battle-report 统一维护；原生只负责取领地数据、注入桥、返回导航。
 */
@Component
export struct BattleReportPage {
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: BattleBridge = new BattleBridge();

  @State loading: boolean = true;
  @State failed: boolean = false;
  @State battleJson: string = '';

  aboutToAppear(): void {
    this.bridge.setContext(getContext(this) as common.UIAbilityContext);
    this.bridge.setSnapshotProvider(() => this.getUIContext().getComponentSnapshot().get('battleWeb'));
    this.load();
  }

  private load(): void {
    const id: string = Nav.params.territoryId;
    if (id.length === 0) {
      this.failed = true;
      this.loading = false;
      return;
    }
    const run = async (): Promise<void> => {
      this.loading = true;
      this.failed = false;
      try {
        const territory: Territory = await TerritoryService.get().detail(id);
        this.battleJson = JSON.stringify(territory);
        this.bridge.setBattle(this.battleJson);
        this.loading = false;
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
        this.loading = false;
      }
    };
    run();
  }

  build() {
    NavDestination() {
      Column() {
        if (this.loading) {
          Column({ space: 12 }) {
            LoadingProgress().width(32).height(32).color(ThemeService.tokens().run);
            Text('正在生成战报…').fontSize(FontSize.SMALL).fontColor(ThemeService.tokens().textTertiary)
          }
          .width('100%').height('100%').justifyContent(FlexAlign.Center)
        } else if (this.failed) {
          Column({ space: 14 }) {
            Text('战报暂时打不开').fontSize(FontSize.TITLE).fontWeight(FontWeight.Medium)
            Text('这块领地可能已被合并或删除。').fontSize(FontSize.SMALL).fontColor(ThemeService.tokens().textTertiary)
            Button('重试').onClick(() => this.load())
          }
          .width('100%').height('100%').justifyContent(FlexAlign.Center)
        } else {
          Web({
            src: $rawfile('battle-report/index.html'),
            controller: this.controller
          })
            .id('battleWeb')
          .javaScriptAccess(true)
            .domStorageAccess(true)
            .fileAccess(true)
            .javaScriptProxy({
              object: this.bridge,
              name: 'BattleBridge',
              methodList: ['getBattle', 'getMap', 'capturePage', 'back', 'track', 'saveImage', 'shareImage'],
              asyncMethodList: ['saveImage', 'shareImage'],
              controller: this.controller
            })
            .onConsole((event: OnConsoleEvent) => {
              Logger.info(TAG, 'console ' + event.message.getMessage());
              return false;
            })
            .onPageEnd((event) => {
              Logger.info(TAG, 'page end ' + event.url);
              Logger.info(TAG, 'proxy methodList=getBattle,getMap,capturePage,back,track,saveImage,shareImage ' +
                'asyncMethodList=saveImage,shareImage');
              this.bridge.logProxyProbe('pageEnd methodList=getBattle,getMap,capturePage,back,track,saveImage,shareImage ' +
                'asyncMethodList=saveImage,shareImage');
              setTimeout(() => {
                this.bridge.precapture();
              }, 1500);
              this.controller.runJavaScript(
                "JSON.stringify({" +
                "capturePage: typeof (window.BattleBridge && window.BattleBridge.capturePage)," +
                "saveImage: typeof (window.BattleBridge && window.BattleBridge.saveImage)," +
                "getMap: typeof (window.BattleBridge && window.BattleBridge.getMap)," +
                "getBattle: typeof (window.BattleBridge && window.BattleBridge.getBattle)," +
                "keys: Object.keys(window.BattleBridge || {})" +
                "})"
              ).then((result: string) => {
                Logger.info(TAG, 'proxy probe ' + result);
                this.bridge.logProxyProbe('result ' + result);
              }).catch((error: Error) => {
                Logger.warn(TAG, 'proxy probe failed ' + JSON.stringify(error));
                this.bridge.logProxyProbe('failed ' + JSON.stringify(error));
              });
            })
            .backgroundColor('#070A08')
            .width('100%')
            .height('100%')
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor(ThemeService.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}