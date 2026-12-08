import { Sport } from '../common/Types';

/** 页面间参数。页面的参数都很短，集中放在这里，避免 Navigation 参数类型转换。 */
export class NavParams {
  sessionId: string = '';
  recordId: string = '';
  territoryId: string = '';
  sport: Sport = Sport.Run;
  sportProvided: boolean = false;
  bbox: number[] | null = null;
  feedbackId: string = '';
  fixture: string = '';
}

/** 页面名常量与导航入口。 */
export class Nav {
  static readonly WORKOUT: string = 'WorkoutPage';
  static readonly SETTLEMENT: string = 'SettlementPage';
  static readonly RECORDS: string = 'RecordsPage';
  static readonly RECORD_DETAIL: string = 'RecordDetailPage';
  static readonly MINE: string = 'MinePage';
  static readonly MEMBER: string = 'MemberPage';
  static readonly LEADERBOARD: string = 'LeaderboardPage';
  static readonly NOTIFICATIONS: string = 'NotificationsPage';
  static readonly PRIVACY: string = 'PrivacyPage';
  static readonly RULES: string = 'RulesPage';
  static readonly DELETE_ACCOUNT: string = 'DeleteAccountPage';
  static readonly FEEDBACK: string = 'FeedbackPage';
  static readonly FEEDBACK_HISTORY: string = 'FeedbackHistoryPage';
  static readonly FEEDBACK_DETAIL: string = 'FeedbackDetailPage';
  static readonly SETTINGS: string = 'SettingsPage';
  static readonly CHRONICLE: string = 'ChroniclePage';
  static readonly BATTLE_REPORT: string = 'BattleReportPage';
  static readonly PASSPORT: string = 'PassportPage';
  static readonly SEASON: string = 'SeasonPage';
  static readonly OPPONENTS: string = 'OpponentsPage';
  static readonly CHANGES: string = 'ChangesPage';
  static readonly LOST: string = 'LostPage';
  static readonly CRAFT_BENCH: string = 'CraftBenchPage';
  static readonly VISUAL_FIXTURE: string = 'VisualFixturePage';

  static params: NavParams = new NavParams();
  private static stack: NavPathStack | null = null;

  static bind(stack: NavPathStack): void {
    Nav.stack = stack;
  }

  static push(name: string): void {
    if (Nav.stack !== null) {
      Nav.stack.pushPathByName(name, null);
    }
  }

  static pushWithParams(name: string, params: NavParams): void {
    Nav.params = params;
    Nav.push(name);
  }

  static pop(): void {
    if (Nav.stack !== null) {
      Nav.stack.pop();
    }
  }

  static clearToRoot(): void {
    if (Nav.stack !== null) {
      Nav.stack.clear();
    }
  }

  static canGoBack(): boolean {
    return Nav.stack !== null && Nav.stack.size() > 0;
  }
}
