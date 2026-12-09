import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { Events, EventBus } from '../utils/EventBus';
import { LoginPage } from './LoginPage';
import { HomePage } from './HomePage';
import { WorkoutPage } from './WorkoutPage';
import { SettlementPage } from './SettlementPage';
import { RecordDetailPage } from './RecordDetailPage';
import { RecordsPage } from './RecordsPage';
import { LeaderboardPage } from './LeaderboardPage';
import { NotificationsPage } from './NotificationsPage';
import { PrivacyPage } from './PrivacyPage';
import { RulesPage } from './RulesPage';
import { DeleteAccountPage } from './DeleteAccountPage';
import { FeedbackPage } from './FeedbackPage';
import { FeedbackHistoryPage } from './FeedbackHistoryPage';
import { FeedbackDetailPage } from './FeedbackDetailPage';
import { OnboardingPage } from './OnboardingPage';
import { SettingsPage } from './SettingsPage';
import { ChroniclePage } from './ChroniclePage';
import { BattleReportPage } from './BattleReportPage';
import { PassportPage } from './PassportPage';
import { SeasonPage } from './SeasonPage';
import { OpponentsPage } from './OpponentsPage';
import { ChangesPage } from './ChangesPage';
import { LostPage } from './LostPage';
import { CraftBenchPage } from './CraftBenchPage';
import { VisualFixturePage } from './VisualFixturePage';
import { MemberPage } from './MemberPage';
import { ThemeService } from '../services/ThemeService';

// 后台定位权限状态跨进程保留：缺权限会直接导致息屏断轨迹，启动时要能读到上次结果。
PersistentStorage.persistProp<boolean>('bg.permissionAsked', false);
PersistentStorage.persistProp<boolean>('bg.permissionGranted', false);

/**
 * 唯一 @Entry 页面。登录页与三段主框架是导航根，其余页面压栈。
 * 运动中和结算页全屏压栈，自然盖住底部导航。
 */
@Entry
@Component
struct Index {
  private stack: NavPathStack = new NavPathStack();
  @State loggedIn: boolean = false;
  @StorageLink('onboardingDone') onboarded: boolean = false;
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;

  aboutToAppear(): void {
    PersistentStorage.persistProp<boolean>('onboardingDone', false);
    PersistentStorage.persistProp<boolean>('settings.sound', false);
    PersistentStorage.persistProp<boolean>('settings.haptics', true);
    PersistentStorage.persistProp<boolean>('settings.reduceMotion', false);
    PersistentStorage.persistProp<boolean>('settings.mapLabels', true);
    PersistentStorage.persistProp<boolean>('settings.changeLayer', false);
    PersistentStorage.persistProp<boolean>('settings.notifyRetake', true);
    PersistentStorage.persistProp<boolean>('settings.notifySeason', true);
    PersistentStorage.persistProp<boolean>('settings.notifyBounty', true);
    PersistentStorage.persistProp<string>('appearance.theme', 'liquid_glass');
    PersistentStorage.persistProp<boolean>('appearance.reduceTransparency', false);
    PersistentStorage.persistProp<boolean>('appearance.noticeSeen', false);
    PersistentStorage.persistProp<boolean>('appearance.migrated', false);
    PersistentStorage.persistProp<string>('appearance.motion', 'system');
    PersistentStorage.persistProp<number>('map.labelLimit', 12);
    ThemeService.init();
    // 反馈页的联系方式：成功提交后记住，下次自动回填。
    PersistentStorage.persistProp<string>('feedback.contact', '');
    Nav.bind(this.stack);
    this.loggedIn = AppStore.get().isLoggedIn();
    EventBus.on(Events.AUTH, this.onAuthChanged);
    EventBus.on(Events.ROUTE, this.onRoute);
    this.consumePendingRoute();
  }

  aboutToDisappear(): void {
    EventBus.off(Events.AUTH, this.onAuthChanged);
    EventBus.off(Events.ROUTE, this.onRoute);
  }

  private onAuthChanged = (payload: string): void => {
    const store = AppStore.get();
    const nowLoggedIn = store.isLoggedIn();
    if (!nowLoggedIn && this.stack.size() > 0) {
      this.stack.clear();
    }
    this.loggedIn = nowLoggedIn;
    if (nowLoggedIn) {
      this.consumePendingRoute();
    }
  };

  private onRoute = (payload: string): void => {
    this.consumePendingRoute();
  };

  private consumePendingRoute(): void {
    const route = AppStorage.get<string>('pendingRoute');
    if (route === undefined || route.length === 0) {
      return;
    }
    AppStorage.setOrCreate<string>('pendingRoute', '');
    const store = AppStore.get();
    if (!store.isLoggedIn()) {
      return;
    }
    if (route === 'workout' && store.active !== null) {
      Nav.push(Nav.WORKOUT);
    } else if (route === 'notifications') {
      Nav.push(Nav.NOTIFICATIONS);
    }
  }

  @Builder
  destinations(name: string) {
    if (name === Nav.WORKOUT) {
      WorkoutPage()
    } else if (name === Nav.SETTLEMENT) {
      SettlementPage()
    } else if (name === Nav.RECORD_DETAIL) {
      RecordDetailPage()
    } else if (name === Nav.RECORDS) {
      RecordsPage()
    } else if (name === Nav.LEADERBOARD) {
      LeaderboardPage()
    } else if (name === Nav.NOTIFICATIONS) {
      NotificationsPage()
    } else if (name === Nav.PRIVACY) {
      PrivacyPage()
    } else if (name === Nav.RULES) {
      RulesPage()
    } else if (name === Nav.DELETE_ACCOUNT) {
      DeleteAccountPage()
    } else if (name === Nav.FEEDBACK) {
      FeedbackPage()
    } else if (name === Nav.FEEDBACK_HISTORY) {
      FeedbackHistoryPage()
    } else if (name === Nav.FEEDBACK_DETAIL) {
      FeedbackDetailPage()
    } else if (name === Nav.SETTINGS) {
      SettingsPage()
    } else if (name === Nav.CHRONICLE) {
      ChroniclePage()
    } else if (name === Nav.BATTLE_REPORT) {
      BattleReportPage()
    } else if (name === Nav.PASSPORT) {
      PassportPage()
    } else if (name === Nav.SEASON) {
      SeasonPage()
    } else if (name === Nav.OPPONENTS) {
      OpponentsPage()
    } else if (name === Nav.CHANGES) {
      ChangesPage()
    } else if (name === Nav.LOST) {
      LostPage()
    } else if (name === Nav.CRAFT_BENCH) {
      CraftBenchPage()
    } else if (name === Nav.VISUAL_FIXTURE) {
      VisualFixturePage()
    } else if (name === Nav.MEMBER) {
      MemberPage()
    }
  }

  build() {
    Navigation(this.stack) {
      if (this.loggedIn) {
        HomePage()
      } else if (!this.onboarded) {
        OnboardingPage()
      } else {
        LoginPage()
      }
    }
    .hideTitleBar(true)
    .mode(NavigationMode.Stack)
    .navDestination(this.destinations)
    .backgroundColor(ThemeService.tokens().canvas)
    .width('100%')
    .height('100%')
  }
}
