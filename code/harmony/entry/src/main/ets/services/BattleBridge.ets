import { Nav } from './Nav';
import { Logger } from '../utils/Logger';

const TAG: string = 'BattleBridge';

/**
 * 2.5 战报 Web 容器的原生桥。
 * H5 通过 window.BattleBridge.getBattle(id) 同步拿到领地 JSON；页面级截图/保存由 H5 自己完成。
 */
export class BattleBridge {
  private battleJson: string = '';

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
}