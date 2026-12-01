/**
 * 运行配置。
 *
 * 部署时只需要改 API_BASE：把服务端 /v1 的地址填进来。
 * 同一局域网时填电脑 IP，例如 'http://192.168.1.20:8787/v1'；
 * 手机与电脑不同网段时，可先用 USB 反向端口转发
 * （电脑执行 hdc rport tcp:8787 tcp:8787），再用 127.0.0.1。
 *
 * 当前是实体机联调配置：本地账号登录已打开，正式构建请改回
 * ALLOW_DEV_LOGIN = false 并把 API_BASE 换成正式 HTTPS 地址。
 */
export class AppConfig {
  static readonly API_BASE: string = 'http://127.0.0.1:8787/v1';

  /** 允许本地账号登录（仅调试构建打开）。服务端需同时设 ALLOW_DEV_AUTH=1。 */
  static readonly ALLOW_DEV_LOGIN: boolean = true;

  /** 华为账号登录申请的作用域。 */
  static readonly HUAWEI_SCOPES: string[] = ['openid', 'profile'];

  /** 地图默认相机：未定位时的中国地图中心。 */
  static readonly DEFAULT_LAT: number = 30.2741;
  static readonly DEFAULT_LNG: number = 120.1551;
  static readonly DEFAULT_ZOOM: number = 13;

  /** 记录列表一次拉取条数。 */
  static readonly RECORD_PAGE_SIZE: number = 50;

  static readonly LOG_TAG: string = 'LandEnclosure';
}
