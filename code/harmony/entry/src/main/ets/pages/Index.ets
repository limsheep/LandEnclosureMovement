import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { Events, EventBus } from '../utils/EventBus';
import { LoginPage } from './LoginPage';
import { HomePage } from './HomePage';
import { WorkoutPage } from './WorkoutPage';
import { SettlementPage } from './SettlementPage';
import { RecordDetailPage } from './RecordDetailPage';
import { LeaderboardPage } from './LeaderboardPage';
import { NotificationsPage } from './NotificationsPage';
import { PrivacyPage } from './PrivacyPage';
import { DeleteAccountPage } from './DeleteAccountPage';
import { FeedbackPage } from './FeedbackPage';

/**
 * 唯一 @Entry 页面。登录页与三段主框架是导航根，其余页面压栈。
 * 运动中和结算页全屏压栈，自然盖住底部导航。
 */
@Entry
@Component
struct Index {
  private stack: NavPathStack = new NavPathStack();
  @State loggedIn: boolean = false;

  aboutToAppear(): void {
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
    } else if (name === Nav.LEADERBOARD) {
      LeaderboardPage()
    } else if (name === Nav.NOTIFICATIONS) {
      NotificationsPage()
    } else if (name === Nav.PRIVACY) {
      PrivacyPage()
    } else if (name === Nav.DELETE_ACCOUNT) {
      DeleteAccountPage()
    } else if (name === Nav.FEEDBACK) {
      FeedbackPage()
    }
  }

  build() {
    Navigation(this.stack) {
      if (this.loggedIn) {
        HomePage()
      } else {
        LoginPage()
      }
    }
    .hideTitleBar(true)
    .mode(NavigationMode.Stack)
    .navDestination(this.destinations)
    .backgroundColor($r('app.color.paper'))
    .width('100%')
    .height('100%')
  }
}
