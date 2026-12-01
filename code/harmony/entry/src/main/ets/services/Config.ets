/**
 * 运行配置。
 *
 * 当前指向已部署服务器：http://120.25.102.120/v1（nginx 80 端口反代到 /v1）。
 * 生产建议在 nginx 上启用 HTTPS 后把这里换成 https:// 地址；当前 HTTP 仅供联调。
 */
export class AppConfig {
  static readonly API_BASE: string = 'http://120.25.102.120/v1';

  /** 正式构建关闭本地账号登录，只走华为账号。 */
  static readonly ALLOW_DEV_LOGIN: boolean = false;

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
