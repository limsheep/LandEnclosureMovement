/**
 * 运行配置。
 *
 * 当前指向已部署服务器：https://120-25-102-120.sslip.io/v1。
 * sslip.io 把 120-25-102-120 解析到 120.25.102.120；nginx 443 使用 Let's Encrypt 证书。
 */
export class AppConfig {
  static readonly API_BASE: string = 'https://120-25-102-120.sslip.io/v1';

  /** 正式构建关闭本地账号登录，只走华为账号。 */
  static readonly ALLOW_DEV_LOGIN: boolean = false;

  /** 本地联调：IAP 未配置时用服务端 dev 激活模拟支付。提测前关闭。 */
  static readonly DEV_PAYMENT: boolean = false;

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
