import { authentication } from '@kit.AccountKit';
import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { AppConfig } from './Config';
import { ApiClient } from './ApiClient';
import { AppStore } from './AppStore';
import { LocalDb } from './LocalDb';
import { MeResponse, User } from '../common/Types';
import { Copy } from '../common/Copy';
import { AppError, Logger } from '../utils/Logger';

const TAG: string = 'AuthService';

/**
 * 登录态与华为账号授权。
 *
 * token 只存一处权威值（本类 this.token），并同步给 ApiClient 与 AppStore；
 * preferences 只做持久化，AppStore 只做页面可观察快照。
 */
export class AuthService {
  private static readonly PREFS_NAME: string = 'auth';
  private static readonly TOKEN_KEY: string = 'auth.token';
  /**
   * 上次登录成功时的用户快照。断网启动时 /me 拿不到，用它把界面顶起来，
   * 否则用户会被踢回登录页——而登录本身又要联网。
   */
  private static readonly USER_KEY: string = 'auth.user';
  private static readonly USER_CANCEL_CODE: number = 1001502012;

  private static instance: AuthService | null = null;

  private token: string = '';
  private context: common.UIAbilityContext | null = null;
  private prefs: preferences.Preferences | null = null;

  static get(): AuthService {
    if (AuthService.instance === null) {
      AuthService.instance = new AuthService();
    }
    return AuthService.instance;
  }

  /**
   * 读本机 token，用同一 token 拉 /me。
   *
   * 只有服务端明确回 401 才清掉 token：网络抖动、请求超时、服务端 5xx
   * 都可能只是“这会儿连不上”，把 token 清掉等于把用户踢回登录页，
   * 还要重新走一遍华为账号授权。这类失败保留 token，下次启动自动重试。
   */
  async restoreSession(): Promise<boolean> {
    let token = '';
    try {
      token = await this.readToken();
    } catch (error) {
      Logger.warn(TAG, 'restoreSession readToken failed: ' + JSON.stringify(error));
      return false;
    }
    if (token.length === 0) {
      return false;
    }
    ApiClient.get().setToken(token);
    try {
      const me: MeResponse = await ApiClient.get().me();
      this.token = token;
      // 先写 user 再发 AUTH 事件：Index 的 onAuthChanged 用 isLoggedIn() 判断，
      // 两者都就绪后切换主框架。
      AppStore.get().applyMe(me);
      AppStore.get().setToken(token);
      await this.writeUser(me.user);
      return true;
    } catch (error) {
      const code: string = error instanceof AppError ? error.code : 'NETWORK';
      Logger.warn(TAG, 'restoreSession /me failed: ' + code);
      if (code === 'UNAUTHORIZED') {
        try {
          await this.clearToken();
        } catch (clearError) {
          Logger.warn(TAG, 'clear token after restore failure failed');
        }
        ApiClient.get().setToken('');
        this.token = '';
        AppStore.get().reset();
        return false;
      }
      // 断网、超时、5xx：token 留着，用上次的用户快照先进主界面。
      // 跑步要能在没网时用，登录页在离线时是个死胡同。
      const cached = await this.readUser();
      if (cached === null) {
        this.token = token;
        return false;
      }
      Logger.info(TAG, 'restoreSession offline, use cached profile');
      this.token = token;
      AppStore.get().setUser(cached);
      AppStore.get().setToken(token);
      return true;
    }
  }

  /**
   * 华为账号授权登录。用户取消时抛 AppError('LOGIN_CANCEL')。
   * 注意：AuthorizationWithHuaweiIDResponse 的凭证在 data 里
   * （data.authorizationCode / data.idToken），不是响应对象顶层。
   */
  async loginWithHuawei(context: common.UIAbilityContext): Promise<User> {
    this.context = context;
    try {
      const state = this.randomState();
      const request = new authentication.HuaweiIDProvider().createAuthorizationWithHuaweiIDRequest();
      request.scopes = AppConfig.HUAWEI_SCOPES;
      request.permissions = ['idtoken', 'serviceauthcode'];
      request.state = state;
      // AuthorizationWithHuaweiIDRequest 没有 forceLogin；等价的开关是
      // forceAuthorization。登录按钮需要拉起授权页，因此为 true。
      request.forceAuthorization = true;
      const controller = new authentication.AuthenticationController(context);
      const response = (await controller.executeRequest(request)) as
        authentication.AuthorizationWithHuaweiIDResponse;

      if (response.state !== undefined && response.state.length > 0 && response.state !== state) {
        throw new AppError('LOGIN_FAILED', '登录校验没有通过，请再试一次');
      }
      let code: string = '';
      let idToken: string = '';
      const credential = response.data;
      if (credential !== undefined) {
        code = credential.authorizationCode === undefined ? '' : credential.authorizationCode;
        idToken = credential.idToken === undefined ? '' : credential.idToken;
      }
      if (code.length === 0) {
        throw new AppError('LOGIN_FAILED', '华为账号没有返回登录凭证');
      }
      const auth = await ApiClient.get().loginHuawei(code, idToken, '', '');
      const me = await this.completeLogin(auth.token);
      return me.user;
    } catch (error) {
      throw this.loginError(error);
    }
  }

  /** 仅调试构建。AppConfig.ALLOW_DEV_LOGIN 关闭时直接拒绝。 */
  async devLogin(nickname: string): Promise<User> {
    if (!AppConfig.ALLOW_DEV_LOGIN) {
      throw new AppError('DEV_LOGIN_DISABLED', '当前版本不提供本地登录');
    }
    try {
      const auth = await ApiClient.get().devLogin(nickname);
      const me = await this.completeLogin(auth.token);
      return me.user;
    } catch (error) {
      throw this.loginError(error);
    }
  }

  /** 刷新 AppStore.user / layers。页面在结算、放弃领地后调用。 */
  async refreshMe(): Promise<void> {
    try {
      const token = this.token.length > 0 ? this.token : AppStore.get().token;
      if (token.length === 0) {
        throw new AppError('UNAUTHORIZED', '请先登录');
      }
      ApiClient.get().setToken(token);
      const me: MeResponse = await ApiClient.get().me();
      this.token = token;
      AppStore.get().applyMe(me);
      await this.writeUser(me.user);
    } catch (error) {
      if (error instanceof AppError) {
        if (error.code === 'UNAUTHORIZED' && this.token.length > 0) {
          // token 真的失效了（服务端换库、过期、被注销）：回登录页，
          // 不要继续拿旧快照渲染「我的」，那样只会显示成 0 块。
          await this.expireSession();
        }
        throw error;
      }
      Logger.warn(TAG, 'refreshMe failed: ' + JSON.stringify(error));
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  /** 登录态失效：清本机 token 与内存快照，Index 收到 AUTH 事件后回登录页。 */
  private async expireSession(): Promise<void> {
    try {
      await this.clearToken();
    } catch (error) {
      Logger.warn(TAG, 'clear token after 401 failed: ' + JSON.stringify(error));
    }
    ApiClient.get().setToken('');
    this.token = '';
    AppStore.get().reset();
  }

  async updateNickname(nickname: string): Promise<void> {
    const trimmed = nickname.trim();
    if (trimmed.length < 2 || trimmed.length > 16) {
      throw new AppError('INVALID_NICKNAME', '昵称需要 2–16 个字符');
    }
    try {
      const user: User = await ApiClient.get().updateNickname(trimmed);
      AppStore.get().setUser(user);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      Logger.warn(TAG, 'updateNickname failed: ' + JSON.stringify(error));
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  async updateAvatar(data: string, mimeType: string): Promise<void> {
    if (data.length === 0) {
      throw new AppError('INVALID_AVATAR', '头像数据为空');
    }
    try {
      const user: User = await ApiClient.get().uploadAvatar(data, mimeType);
      AppStore.get().setUser(user);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      Logger.warn(TAG, 'updateAvatar failed: ' + JSON.stringify(error));
      throw new AppError('NETWORK', '网络不可用');
    }
  }

  /**
   * 退出登录：清 token 与内存快照，但不动本机数据库。
   * 未结束的运动仍属于这个账号（PRD FR-1），再次登录可以继续。
   */
  async logout(): Promise<void> {
    try {
      await this.clearToken();
    } catch (error) {
      Logger.warn(TAG, 'logout clear token failed: ' + JSON.stringify(error));
    }
    ApiClient.get().setToken('');
    this.token = '';
    AppStore.get().reset();
  }

  getToken(): string {
    return this.token;
  }

  isLoggedIn(): boolean {
    return this.token.length > 0 && AppStore.get().isLoggedIn();
  }

  /** 登录成功后统一收尾：同一 token 拉 /me → 持久化 → 更新 AppStore。 */
  private async completeLogin(token: string): Promise<MeResponse> {
    if (token.length === 0) {
      throw new AppError('LOGIN_FAILED', '登录没有返回凭证，请再试一次');
    }
    ApiClient.get().setToken(token);
    const me: MeResponse = await ApiClient.get().me();
    this.token = token;
    try {
      await this.writeToken(token);
    } catch (error) {
      Logger.warn(TAG, 'token persist failed: ' + JSON.stringify(error));
    }
    // 顺序见 restoreSession 的注释。
    AppStore.get().applyMe(me);
    AppStore.get().setToken(token);
    await this.writeUser(me.user);
    return me;
  }

  /**
   * restoreSession 没有 context 参数，而 preferences 必须有 Context。
   * EntryAbility 在 restore 之前调用 LocalDb.init(context)，这里复用它持有的
   * UIAbilityContext；登录时则直接用 loginWithHuawei 传入的 context。
   */
  private async openPreferences(): Promise<preferences.Preferences> {
    if (this.prefs !== null) {
      return this.prefs;
    }
    try {
      const context: common.UIAbilityContext | null =
        this.context !== null ? this.context : LocalDb.get().getContext();
      if (context === null) {
        throw new AppError('NO_CONTEXT', '本机存储还没有准备好');
      }
      const store = await preferences.getPreferences(context, AuthService.PREFS_NAME);
      this.prefs = store;
      return store;
    } catch (error) {
      throw this.storageError('打开本机登录存储失败', error);
    }
  }

  private async readToken(): Promise<string> {
    try {
      const store = await this.openPreferences();
      const value = await store.get(AuthService.TOKEN_KEY, '');
      if (typeof value === 'string') {
        return value;
      }
      return '';
    } catch (error) {
      throw this.storageError('读取登录状态失败', error);
    }
  }

  private async writeToken(token: string): Promise<void> {
    try {
      const store = await this.openPreferences();
      await store.put(AuthService.TOKEN_KEY, token);
      await store.flush();
    } catch (error) {
      throw this.storageError('保存登录状态失败', error);
    }
  }

  private async clearToken(): Promise<void> {
    try {
      const store = await this.openPreferences();
      await store.delete(AuthService.TOKEN_KEY);
      await store.delete(AuthService.USER_KEY);
      await store.flush();
    } catch (error) {
      throw this.storageError('清除登录状态失败', error);
    }
  }

  /** 用户快照写盘：断网启动时 restoreSession 用它顶住界面。失败不影响登录。 */
  private async writeUser(user: User): Promise<void> {
    try {
      const store = await this.openPreferences();
      await store.put(AuthService.USER_KEY, JSON.stringify(user));
      await store.flush();
    } catch (error) {
      Logger.warn(TAG, 'cache user failed: ' + JSON.stringify(error));
    }
  }

  private async readUser(): Promise<User | null> {
    try {
      const store = await this.openPreferences();
      const value = await store.get(AuthService.USER_KEY, '');
      if (typeof value !== 'string' || value.length === 0) {
        return null;
      }
      const parsed = JSON.parse(value) as User;
      if (parsed === null || typeof parsed.id !== 'string' || parsed.id.length === 0) {
        return null;
      }
      return parsed;
    } catch (error) {
      Logger.warn(TAG, 'read cached user failed: ' + JSON.stringify(error));
      return null;
    }
  }

  private storageError(action: string, error: Object): AppError {
    if (error instanceof AppError) {
      return error;
    }
    Logger.warn(TAG, action + ': ' + JSON.stringify(error));
    return new AppError('STORAGE', action);
  }

  private randomState(): string {
    const time = Date.now().toString(36);
    const random = Math.floor(Math.random() * 1000000000).toString(36);
    return 'st-' + time + '-' + random;
  }

  private loginError(error: Object): AppError {
    if (error instanceof AppError) {
      return error;
    }
    if (this.isUserCancel(error)) {
      return new AppError('LOGIN_CANCEL', Copy.loginCancelled());
    }
    const business = error as BusinessError;
    const code: number = typeof business.code === 'number' ? business.code : 0;
    // 错误码只写日志：界面上要给的是“为什么没登上、接下来做什么”，不是一串数字。
    Logger.error(TAG, 'login failed: code=' + code.toString() +
      ' message=' + String(business.message));
    return new AppError('LOGIN_FAILED', Copy.loginFailureReason(code));
  }

  private isUserCancel(error: Object): boolean {
    const business = error as BusinessError;
    const code: number = typeof business.code === 'number'
      ? business.code
      : Number(business.code);
    if (code === AuthService.USER_CANCEL_CODE) {
      return true;
    }
    const message = String(business.message);
    const lower = message.toLowerCase();
    return lower.indexOf('cancel') >= 0 || message.indexOf('取消') >= 0;
  }
}
