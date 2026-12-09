import { AbilityConstant, Configuration, ConfigurationConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { Logger } from '../utils/Logger';
import { EventBus, Events } from '../utils/EventBus';
import { AuthService } from '../services/AuthService';
import { Tracker } from '../services/Tracker';
import { SyncService } from '../services/SyncService';
import { NotificationService } from '../services/NotificationService';
import { LocalDb } from '../services/LocalDb';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'EntryAbility';

export default class EntryAbility extends UIAbility {
  private windowStage: window.WindowStage | null = null;

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    this.context.getApplicationContext().setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET);
    ThemeService.setDark(this.context.config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK);
    Logger.info(TAG, 'onCreate');
    this.captureRoute(want);
    this.bootstrap();
  }

  onConfigurationUpdate(newConfig: Configuration): void {
    const dark = newConfig.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    ThemeService.setDark(dark);
    this.applySystemBar(dark);
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    this.captureRoute(want);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    this.windowStage = windowStage;
    this.applySystemBar(ThemeService.isDark());
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        Logger.error(TAG, 'loadContent failed: ' + JSON.stringify(err));
        return;
      }
      Logger.info(TAG, 'loadContent ok');
    });
  }

  /** 系统栏图标随主题明暗反转，避免深色页面上出现黑图标。 */
  private applySystemBar(dark: boolean): void {
    const stage = this.windowStage;
    if (stage === null) {
      return;
    }
    try {
      const mainWindow = stage.getMainWindowSync();
      mainWindow.setWindowSystemBarProperties({
        isStatusBarLightIcon: dark,
        isNavigationBarLightIcon: dark,
        statusBarContentColor: dark ? '#FFFFFF' : '#000000',
        navigationBarContentColor: dark ? '#FFFFFF' : '#000000'
      });
    } catch (error) {
      Logger.warn(TAG, 'applySystemBar failed');
    }
  }

  onForeground(): void {
    Logger.info(TAG, 'onForeground');
    EventBus.emit(Events.APP_FOREGROUND, 'foreground');
    Tracker.get().onAppForeground();
    SyncService.get().start();
  }

  onBackground(): void {
    Logger.info(TAG, 'onBackground');
    Tracker.get().onAppBackground();
    // 切后台再补一次长时任务：权限是用户后来才给的、或系统回收过任务，都能在这里接上。
    Tracker.get().ensureContinuousTask();
  }

  onWindowStageDestroy(): void {
    Logger.info(TAG, 'onWindowStageDestroy');
  }

  onDestroy(): void {
    Logger.info(TAG, 'onDestroy');
  }

  /** 通知点按带 route 参数，交给首页处理后置导航。 */
  private captureRoute(want: Want): void {
    if (want.parameters === undefined) {
      return;
    }
    const route = want.parameters['route'];
    if (typeof route === 'string' && route.length > 0) {
      AppStorage.setOrCreate<string>('pendingRoute', route);
      EventBus.emit(Events.ROUTE, route);
      Logger.info(TAG, 'pendingRoute=' + route);
    }
  }

  /** 启动期恢复：本机库、登录态、进行中的运动、补传队列。 */
  private bootstrap(): void {
    const init = async (): Promise<void> => {
      try {
        await LocalDb.get().init(this.context);
      } catch (error) {
        Logger.error(TAG, 'LocalDb init failed: ' + JSON.stringify(error));
      }
      try {
        await NotificationService.get().init(this.context);
      } catch (error) {
        Logger.error(TAG, 'NotificationService init failed: ' + JSON.stringify(error));
      }
      try {
        const loggedIn = await AuthService.get().restoreSession();
        if (loggedIn) {
          await Tracker.get().restoreIfNeeded();
          SyncService.get().start();
        }
      } catch (error) {
        Logger.error(TAG, 'session restore failed: ' + JSON.stringify(error));
      }
    };
    init();
  }
}
