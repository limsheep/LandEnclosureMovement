import { http } from '@kit.NetworkKit';
import { AppConfig } from './Config';
import {
  AuthResponse,
  FeedbackCreated,
  FeedbackDetail,
  FeedbackDetailResponse,
  FeedbackItem,
  FeedbackListResponse,
  FeedbackResponse,
  NotificationListResponse,
  BountyResponse,
  ChangesResponse,
  LostResponse,
  OpponentResponse,
  PassportResponse,
  PointsUploadResponse,
  SeasonLeaderboard,
  SeasonSummary,
  ReadAllNotificationsResponse,
  SessionCreateResponse,
  SessionDetailResponse,
  SessionListResponse
} from './ApiModels';
import {
  ApiErrorBody,
  CityStampsResponse,
  CityWeeklyResponse,
  FinishResponse,
  Geometry,
  LeaderboardResponse,
  LedgerEntry,
  MeResponse,
  SessionSummary,
  Sport,
  Territory,
  TerritoryListResponse,
  TrackPoint,
  User
} from '../common/Types';
import { AppError, Logger } from '../utils/Logger';

const TAG: string = 'ApiClient';

/** 请求头必须有显式类型，ArkTS 不接受无类型的 Object 字面量。 */
interface RequestHeader {
  'Content-Type': string;
  'Authorization': string;
}

/**
 * 昵称走 POST /v1/me/nickname（API 24 的 http.RequestMethod 没有 PATCH；
 * 服务端保留 PATCH /me 并新增该别名，见 CONTRACTS 第 3 节）。
 */

/** 兼容服务端返回的 Polygon。只在 normalizeGeometry 里解析。 */
class PolygonGeometry {
  type: string = 'Polygon';
  coordinates: number[][][] = [];
}

/** POST /auth/huawei 的请求体。 */
class LoginHuaweiBody {
  code: string = '';
  idToken: string = '';
}

/** POST /auth/huawei 的请求体（服务端可保存昵称头像时）。 */
class LoginHuaweiProfileBody {
  code: string = '';
  idToken: string = '';
  nickname: string = '';
  avatarUrl: string = '';
}

/** POST /auth/dev 的请求体。 */
class DevLoginBody {
  nickname: string = '';
}

/** POST /me/nickname 的请求体。 */
class NicknameBody {
  nickname: string = '';
}

/** POST /me/avatar 的请求体：base64 图片 + MIME。 */
class AvatarBody {
  data: string = '';
  mimeType: string = '';
}

/** POST /feedback 的请求体。 */
class FeedbackBody {
  type: string = 'issue';
  category: string = 'other';
  content: string = '';
  contact: string = '';
  appVersion: string = '';
  versionCode: number = 0;
  platform: string = '';
  deviceModel: string = '';
  osVersion: string = '';
  logText: string = '';
  images: FeedbackImageBody[] = [];
}

export class FeedbackImageBody {
  data: string = '';
  mimeType: string = 'image/jpeg';
}

/** POST /sessions 的请求体。 */
class CreateSessionBody {
  sport: string = Sport.Run;
}

/** API 的轨迹点：时间为 ISO 字符串，字段名 t。 */
class ApiGeoPoint {
  seq: number = 0;
  lat: number = 0;
  lng: number = 0;
  altitude: number | null = null;
  accuracy: number = 0;
  speed: number = 0;
  t: string = '';
}

/** POST /sessions/{id}/points 的请求体。 */
class PointsBody {
  startSeq: number = 0;
  points: ApiGeoPoint[] = [];
}

/** POST /sessions/{id}/finish 的请求体。 */
class FinishBody {
  endedAt: string = '';
  points: ApiGeoPoint[] = [];
}

/** POST /me/nickname 的响应。 */
class UserResponse {
  user: User = new User();
}

/** GET /territories/{id} 的响应。 */
class RenameTerritoryBody {
  name: string = '';
}

class EmblemBody {
  emblem: string = '';
}

class SeasonRewardBody {
  sport: string = 'run';
  threshold: number = 200;
}

class TerritoryResponse {
  territory: Territory = new Territory();
}

/** GET /ledger 的响应。 */
class LedgerListResponse {
  entries: LedgerEntry[] = [];
}

/**
 * /v1 传输层。只做 HTTP、鉴权头、JSON 解析与几何归一，不含业务判断。
 * 所有非 2xx 转成 AppError(code, message, status)，网络错误转 AppError('NETWORK')。
 */
export class ApiClient {
  private static readonly TIMEOUT_MS: number = 15000;
  private static instance: ApiClient | null = null;

  private token: string = '';

  static get(): ApiClient {
    if (ApiClient.instance === null) {
      ApiClient.instance = new ApiClient();
    }
    return ApiClient.instance;
  }

  setToken(token: string): void {
    this.token = token;
  }

  async loginHuawei(code: string, idToken: string, nickname: string, avatarUrl: string): Promise<AuthResponse> {
    try {
      let bodyText: string = '';
      if (nickname.length > 0 || avatarUrl.length > 0) {
        const body = new LoginHuaweiProfileBody();
        body.code = code;
        body.idToken = idToken;
        body.nickname = nickname;
        body.avatarUrl = avatarUrl;
        bodyText = JSON.stringify(body);
      } else {
        const body = new LoginHuaweiBody();
        body.code = code;
        body.idToken = idToken;
        bodyText = JSON.stringify(body);
      }
      const text = await this.request(http.RequestMethod.POST, '/auth/huawei', bodyText);
      const parsed = JSON.parse(text) as AuthResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'loginHuawei');
    }
  }

  async devLogin(nickname: string): Promise<AuthResponse> {
    try {
      const body = new DevLoginBody();
      body.nickname = nickname;
      const text = await this.request(http.RequestMethod.POST, '/auth/dev', JSON.stringify(body));
      const parsed = JSON.parse(text) as AuthResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'devLogin');
    }
  }

  async me(): Promise<MeResponse> {
    try {
      const text = await this.request(http.RequestMethod.GET, '/me', '');
      const parsed = JSON.parse(text) as MeResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'me');
    }
  }

  async updateNickname(nickname: string): Promise<User> {
    try {
      const body = new NicknameBody();
      body.nickname = nickname;
      // API 24 的 RequestMethod 没有 PATCH，服务端提供 POST /me/nickname 别名。
      const text = await this.request(http.RequestMethod.POST, '/me/nickname', JSON.stringify(body));
      const parsed = JSON.parse(text) as UserResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed.user;
    } catch (error) {
      throw this.fail(error, 'updateNickname');
    }
  }

  async uploadAvatar(data: string, mimeType: string): Promise<User> {
    try {
      const body = new AvatarBody();
      body.data = data;
      body.mimeType = mimeType;
      const text = await this.request(http.RequestMethod.POST, '/me/avatar', JSON.stringify(body));
      const parsed = JSON.parse(text) as UserResponse;
      if (parsed === null || parsed.user === undefined) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed.user;
    } catch (error) {
      throw this.fail(error, 'uploadAvatar');
    }
  }

  async submitFeedback(type: string, category: string, content: string, contact: string,
    appVersion: string, versionCode: number, platform: string, deviceModel: string,
    osVersion: string, logText: string, images: FeedbackImageBody[] = []): Promise<FeedbackCreated> {
    try {
      const body = new FeedbackBody();
      body.type = type;
      body.category = category;
      body.content = content;
      body.contact = contact;
      body.appVersion = appVersion;
      body.versionCode = versionCode;
      body.platform = platform;
      body.deviceModel = deviceModel;
      body.osVersion = osVersion;
      body.logText = logText;
      body.images = images;
      const text = await this.request(http.RequestMethod.POST, '/feedback', JSON.stringify(body));
      const parsed = JSON.parse(text) as FeedbackResponse;
      if (parsed === null || parsed.feedback === undefined) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed.feedback;
    } catch (error) {
      throw this.fail(error, 'submitFeedback');
    }
  }

  async myFeedback(): Promise<FeedbackItem[]> {
    try {
      const text = await this.request(http.RequestMethod.GET, '/me/feedback', '');
      const parsed = JSON.parse(text) as FeedbackListResponse;
      return parsed === null ? [] : parsed.items;
    } catch (error) {
      throw this.fail(error, 'myFeedback');
    }
  }

  async feedbackDetail(id: string): Promise<FeedbackDetail> {
    try {
      const text = await this.request(http.RequestMethod.GET,
        '/me/feedback/' + encodeURIComponent(id), '');
      const parsed = JSON.parse(text) as FeedbackDetailResponse;
      if (parsed === null || parsed.feedback === undefined) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed.feedback;
    } catch (error) {
      throw this.fail(error, 'feedbackDetail');
    }
  }

  async deleteAccount(): Promise<void> {
    try {
      await this.request(http.RequestMethod.DELETE, '/me', '');
    } catch (error) {
      throw this.fail(error, 'deleteAccount');
    }
  }

  async createSession(sport: Sport): Promise<SessionSummary> {
    try {
      const body = new CreateSessionBody();
      body.sport = sport;
      const text = await this.request(http.RequestMethod.POST, '/sessions', JSON.stringify(body));
      const parsed = JSON.parse(text) as SessionCreateResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed.session;
    } catch (error) {
      throw this.fail(error, 'createSession');
    }
  }

  async listSessions(limit: number, before: string = ''): Promise<SessionListResponse> {
    try {
      let path = '/sessions?limit=' + limit;
      if (before.length > 0) {
        path += '&before=' + encodeURIComponent(before);
      }
      const text = await this.request(http.RequestMethod.GET, path, '');
      const parsed = JSON.parse(text) as SessionListResponse;
      if (parsed === null) {
        return new SessionListResponse();
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'listSessions');
    }
  }

  async sessionDetail(sessionId: string): Promise<SessionDetailResponse> {
    try {
      const text = await this.request(http.RequestMethod.GET,
        '/sessions/' + encodeURIComponent(sessionId), '');
      const parsed = JSON.parse(text) as SessionDetailResponse;
      if (parsed === null || parsed.session === undefined) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'sessionDetail');
    }
  }

  async appendPoints(sessionId: string, startSeq: number, points: TrackPoint[]): Promise<number> {
    try {
      const body = new PointsBody();
      body.startSeq = startSeq;
      body.points = this.toApiPoints(points);
      const path = '/sessions/' + encodeURIComponent(sessionId) + '/points';
      const text = await this.request(http.RequestMethod.POST, path, JSON.stringify(body));
      const parsed = JSON.parse(text) as PointsUploadResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed.nextSeq;
    } catch (error) {
      throw this.fail(error, 'appendPoints');
    }
  }

  async pauseSession(sessionId: string): Promise<void> {
    try {
      const path = '/sessions/' + encodeURIComponent(sessionId) + '/pause';
      await this.request(http.RequestMethod.POST, path, '');
    } catch (error) {
      throw this.fail(error, 'pauseSession');
    }
  }

  async resumeSession(sessionId: string): Promise<void> {
    try {
      const path = '/sessions/' + encodeURIComponent(sessionId) + '/resume';
      await this.request(http.RequestMethod.POST, path, '');
    } catch (error) {
      throw this.fail(error, 'resumeSession');
    }
  }

  async finishSession(sessionId: string, endedAtIso: string, points: TrackPoint[]): Promise<FinishResponse> {
    try {
      const body = new FinishBody();
      body.endedAt = endedAtIso;
      body.points = this.toApiPoints(points);
      const path = '/sessions/' + encodeURIComponent(sessionId) + '/finish';
      const text = await this.request(http.RequestMethod.POST, path, JSON.stringify(body));
      const parsed = JSON.parse(text) as FinishResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      if (parsed.geometry !== null) {
        parsed.geometry = this.normalizeGeometry(parsed.geometry);
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'finishSession');
    }
  }

  async deleteSession(sessionId: string): Promise<void> {
    try {
      const path = '/sessions/' + encodeURIComponent(sessionId);
      await this.request(http.RequestMethod.DELETE, path, '');
    } catch (error) {
      throw this.fail(error, 'deleteSession');
    }
  }

  /** GET /me/city/weekly：本周城市周报。 */
  async cityWeekly(): Promise<CityWeeklyResponse> {
    try {
      const text = await this.request(http.RequestMethod.GET, '/me/city/weekly', '');
      const parsed = JSON.parse(text) as CityWeeklyResponse;
      return parsed === null ? new CityWeeklyResponse() : parsed;
    } catch (error) {
      throw this.fail(error, 'cityWeekly');
    }
  }
  /** GET /me/city/stamps：城市印章。 */
  async cityStamps(): Promise<CityStampsResponse> {
    try {
      const text = await this.request(http.RequestMethod.GET, '/me/city/stamps', '');
      const parsed = JSON.parse(text) as CityStampsResponse;
      return parsed === null ? new CityStampsResponse() : parsed;
    } catch (error) {
      throw this.fail(error, 'cityStamps');
    }
  }
  async territories(sport: Sport, bbox: number[], zoom: number): Promise<TerritoryListResponse> {
    try {
      const path = '/territories?sport=' + encodeURIComponent(sport) +
        '&bbox=' + this.bboxValue(bbox) +
        '&zoom=' + Math.round(zoom).toString();
      const text = await this.request(http.RequestMethod.GET, path, '');
      const parsed = JSON.parse(text) as TerritoryListResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      for (const territory of parsed.territories) {
        territory.geometry = this.normalizeGeometry(territory.geometry);
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'territories');
    }
  }

  async territory(id: string): Promise<Territory> {
    try {
      const path = '/territories/' + encodeURIComponent(id);
      const text = await this.request(http.RequestMethod.GET, path, '');
      const parsed = JSON.parse(text) as TerritoryResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      parsed.territory.geometry = this.normalizeGeometry(parsed.territory.geometry);
      return parsed.territory;
    } catch (error) {
      throw this.fail(error, 'territory');
    }
  }

  async renameTerritory(id: string, name: string): Promise<Territory> {
    try {
      const body = new RenameTerritoryBody();
      body.name = name;
      const path = '/territories/' + encodeURIComponent(id) + '/name';
      const text = await this.request(http.RequestMethod.POST, path, JSON.stringify(body));
      const parsed = JSON.parse(text) as TerritoryResponse;
      if (parsed === null || parsed.territory === undefined) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      parsed.territory.geometry = this.normalizeGeometry(parsed.territory.geometry);
      return parsed.territory;
    } catch (error) {
      throw this.fail(error, 'renameTerritory');
    }
  }

  async setTerritoryEmblem(id: string, emblem: string): Promise<Territory> {
    try {
      const body = new EmblemBody();
      body.emblem = emblem;
      const path = '/territories/' + encodeURIComponent(id) + '/emblem';
      const text = await this.request(http.RequestMethod.POST, path, JSON.stringify(body));
      const parsed = JSON.parse(text) as TerritoryResponse;
      if (parsed === null || parsed.territory === undefined) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      parsed.territory.geometry = this.normalizeGeometry(parsed.territory.geometry);
      return parsed.territory;
    } catch (error) {
      throw this.fail(error, 'setTerritoryEmblem');
    }
  }

  async abandonTerritory(id: string): Promise<void> {
    try {
      const path = '/territories/' + encodeURIComponent(id);
      await this.request(http.RequestMethod.DELETE, path, '');
    } catch (error) {
      throw this.fail(error, 'abandonTerritory');
    }
  }

  async ledger(sport: Sport): Promise<LedgerEntry[]> {
    try {
      const path = '/ledger?sport=' + encodeURIComponent(sport) + '&limit=100';
      const text = await this.request(http.RequestMethod.GET, path, '');
      const parsed = JSON.parse(text) as LedgerListResponse;
      if (parsed === null || parsed.entries === undefined) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed.entries;
    } catch (error) {
      throw this.fail(error, 'ledger');
    }
  }

  async leaderboard(sport: Sport, scope: string, city: string): Promise<LeaderboardResponse> {
    try {
      let path = '/leaderboard?sport=' + encodeURIComponent(sport) +
        '&scope=' + encodeURIComponent(scope);
      if (city.length > 0) {
        path = path + '&city=' + encodeURIComponent(city);
      }
      const text = await this.request(http.RequestMethod.GET, path, '');
      const parsed = JSON.parse(text) as LeaderboardResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'leaderboard');
    }
  }

  async notifications(limit: number): Promise<NotificationListResponse> {
    try {
      const capped = Math.max(1, Math.round(limit));
      const text = await this.request(http.RequestMethod.GET, '/notifications?limit=' + capped.toString(), '');
      const parsed = JSON.parse(text) as NotificationListResponse;
      if (parsed === null) {
        throw new AppError('PARSE', '服务返回的数据无法识别');
      }
      return parsed;
    } catch (error) {
      throw this.fail(error, 'notifications');
    }
  }

  async lost(): Promise<LostResponse> {
    try {
      const text = await this.request(http.RequestMethod.GET, '/me/lost', '');
      return JSON.parse(text) as LostResponse;
    } catch (error) {
      throw this.fail(error, 'lost');
    }
  }

  async changes(sport: Sport): Promise<ChangesResponse> {
    try {
      const text = await this.request(http.RequestMethod.GET,
        '/changes?sport=' + encodeURIComponent(sport) + '&days=7', '');
      return JSON.parse(text) as ChangesResponse;
    } catch (error) {
      throw this.fail(error, 'changes');
    }
  }

  async opponents(sport: Sport, bbox: number[]): Promise<OpponentResponse> {
    try {
      const path = '/opponents?sport=' + encodeURIComponent(sport) +
        '&bbox=' + encodeURIComponent(bbox.join(','));
      const text = await this.request(http.RequestMethod.GET, path, '');
      return JSON.parse(text) as OpponentResponse;
    } catch (error) {
      throw this.fail(error, 'opponents');
    }
  }

  async bounties(sport: Sport): Promise<BountyResponse> {
    try {
      const text = await this.request(http.RequestMethod.GET,
        '/me/bounties?sport=' + encodeURIComponent(sport), '');
      return JSON.parse(text) as BountyResponse;
    } catch (error) {
      throw this.fail(error, 'bounties');
    }
  }

  async season(sport: Sport): Promise<SeasonSummary> {
    try {
      const text = await this.request(http.RequestMethod.GET,
        '/me/season?sport=' + encodeURIComponent(sport), '');
      return JSON.parse(text) as SeasonSummary;
    } catch (error) {
      throw this.fail(error, 'season');
    }
  }

  async claimSeasonReward(sport: Sport, threshold: number): Promise<void> {
    try {
      const body = new SeasonRewardBody();
      body.sport = sport;
      body.threshold = threshold;
      await this.request(http.RequestMethod.POST, '/me/season/reward', JSON.stringify(body));
    } catch (error) {
      throw this.fail(error, 'claimSeasonReward');
    }
  }

  async seasonLeaderboard(sport: Sport, scope: string): Promise<SeasonLeaderboard> {
    try {
      const text = await this.request(http.RequestMethod.GET,
        '/season/leaderboard?sport=' + encodeURIComponent(sport) +
        '&scope=' + encodeURIComponent(scope), '');
      return JSON.parse(text) as SeasonLeaderboard;
    } catch (error) {
      throw this.fail(error, 'seasonLeaderboard');
    }
  }

  async passport(): Promise<PassportResponse> {
    try {
      const text = await this.request(http.RequestMethod.GET, '/me/passport', '');
      return JSON.parse(text) as PassportResponse;
    } catch (error) {
      throw this.fail(error, 'passport');
    }
  }

  async readAllNotifications(): Promise<ReadAllNotificationsResponse> {
    try {
      const text = await this.request(http.RequestMethod.POST, '/notifications/read-all', '');
      return JSON.parse(text) as ReadAllNotificationsResponse;
    } catch (error) {
      throw this.fail(error, 'readAllNotifications');
    }
  }

  async readNotification(id: string): Promise<void> {
    try {
      const path = '/notifications/' + encodeURIComponent(id) + '/read';
      await this.request(http.RequestMethod.POST, path, '');
    } catch (error) {
      throw this.fail(error, 'readNotification');
    }
  }

  /** H5 会员中心桥使用：返回服务端原始 JSON，不在原生侧重做一遍模型。 */
  async memberGet(path: string): Promise<string> {
    try {
      return await this.request(http.RequestMethod.GET, path, '');
    } catch (error) {
      throw this.fail(error, 'memberGet');
    }
  }

  /** H5 会员中心桥使用：POST 原始 JSON。 */
  async memberPost(path: string, body: string): Promise<string> {
    try {
      return await this.request(http.RequestMethod.POST, path, body);
    } catch (error) {
      throw this.fail(error, 'memberPost');
    }
  }

  /** 统一的 HTTP 出口：拼地址、带鉴权、超时、错误码转换、释放资源。 */
  private async request(method: http.RequestMethod, path: string, body: string): Promise<string> {
    const url = AppConfig.API_BASE + path;
    const options: http.HttpRequestOptions = {
      method: method,
      header: this.buildHeader(),
      connectTimeout: ApiClient.TIMEOUT_MS,
      readTimeout: ApiClient.TIMEOUT_MS,
      expectDataType: http.HttpDataType.STRING,
      usingCache: false
    };
    if (body.length > 0) {
      options.extraData = body;
    }
    let client: http.HttpRequest | null = null;
    try {
      client = http.createHttp();
      const response: http.HttpResponse = await client.request(url, options);
      const status: number = Number(response.responseCode);
      const text: string = this.responseText(response);
      if (status >= 200 && status < 300) {
        return text;
      }
      if (status <= 0) {
        throw new AppError('NETWORK', '网络不可用');
      }
      throw this.httpError(status, text);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      Logger.warn(TAG, 'network error ' + String(method) + ' ' + path + ': ' + JSON.stringify(error));
      throw new AppError('NETWORK', '网络不可用');
    } finally {
      if (client !== null) {
        client.destroy();
      }
    }
  }

  private buildHeader(): Object {
    const header: RequestHeader = {
      'Content-Type': 'application/json',
      'Authorization': this.token.length > 0 ? 'Bearer ' + this.token : ''
    };
    return header;
  }

  private responseText(response: http.HttpResponse): string {
    const result: string | Object | ArrayBuffer = response.result;
    if (typeof result === 'string') {
      return result;
    }
    return JSON.stringify(result);
  }

  private httpError(status: number, text: string): AppError {
    let code: string = this.codeForStatus(status);
    let message: string = this.statusMessage(status);
    if (text.length > 0) {
      try {
        const body = JSON.parse(text) as ApiErrorBody;
        if (body !== null && body.error !== undefined && body.error !== null) {
          if (body.error.code !== undefined && body.error.code.length > 0) {
            code = body.error.code;
          }
          if (body.error.message !== undefined && body.error.message.length > 0) {
            message = body.error.message;
          }
        }
      } catch (parseError) {
        Logger.warn(TAG, 'error body parse failed, status=' + status.toString());
      }
    }
    return new AppError(code, message, status);
  }

  private codeForStatus(status: number): string {
    switch (status) {
      case 400:
        return 'INVALID_ARGUMENT';
      case 401:
        return 'UNAUTHORIZED';
      case 403:
        return 'FORBIDDEN';
      case 404:
        return 'NOT_FOUND';
      case 409:
        return 'CONFLICT';
      case 422:
        return 'UNPROCESSABLE';
      default:
        return 'HTTP_' + status.toString();
    }
  }

  private statusMessage(status: number): string {
    switch (status) {
      case 400:
        return '请求内容不正确';
      case 401:
        return '登录已过期，请重新登录';
      case 403:
        return '没有访问权限';
      case 404:
        return '没有找到这条记录';
      case 409:
        return '状态冲突，请刷新后重试';
      case 422:
        return '这次请求无法处理';
      case 500:
        return '服务暂时不可用';
      default:
        return '请求失败（' + status.toString() + '）';
    }
  }

  private fail(error: Object, action: string): AppError {
    if (error instanceof AppError) {
      return error;
    }
    Logger.error(TAG, action + ' failed: ' + JSON.stringify(error));
    return new AppError('PARSE', '服务返回的数据无法识别');
  }

  private bboxValue(bbox: number[]): string {
    if (bbox.length < 4) {
      return '0.0000,0.0000,0.0000,0.0000';
    }
    return bbox[0].toFixed(4) + ',' + bbox[1].toFixed(4) + ',' +
      bbox[2].toFixed(4) + ',' + bbox[3].toFixed(4);
  }

  private toApiPoints(points: TrackPoint[]): ApiGeoPoint[] {
    const list: ApiGeoPoint[] = [];
    const nowIso = new Date().toISOString();
    for (const point of points) {
      const api = new ApiGeoPoint();
      api.seq = point.seq;
      api.lat = point.lat;
      api.lng = point.lng;
      api.altitude = point.altitude;
      api.accuracy = point.accuracy;
      api.speed = point.speed;
      if (point.ts > 0) {
        api.t = new Date(point.ts).toISOString();
      } else {
        api.t = nowIso;
      }
      list.push(api);
    }
    return list;
  }

  /**
   * 服务端可能返回 Polygon（兼容旧版本）。内部统一按 MultiPolygon 处理，
   * 把 Polygon 的环数组包一层。
   */
  private normalizeGeometry(raw: Geometry): Geometry {
    const geometry = new Geometry();
    geometry.type = 'MultiPolygon';
    if (raw.type === 'Polygon') {
      const polygon = JSON.parse(JSON.stringify(raw)) as PolygonGeometry;
      if (polygon.coordinates.length > 0) {
        geometry.coordinates = [polygon.coordinates];
      }
      return geometry;
    }
    geometry.coordinates = raw.coordinates;
    return geometry;
  }
}
