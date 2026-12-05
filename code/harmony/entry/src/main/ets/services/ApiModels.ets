import { NotificationItem, SessionSummary, TrackPoint, User } from '../common/Types';

/** POST /auth/huawei、/auth/dev 的响应。 */
export class AuthResponse {
  token: string = '';
  user: User = new User();
}

/** GET /notifications 的响应。 */
export class NotificationListResponse {
  notifications: NotificationItem[] = [];
  unread: number = 0;
}

/** GET /sessions/{id} 的响应。 */
export class SessionDetailResponse {
  session: SessionSummary = new SessionSummary();
  points: TrackPoint[] = [];
}

export class SeasonSummary {
  sport: string = 'run';
  weekId: string = '';
  startAt: string = '';
  endAt: string = '';
  points: number = 0;
  nationalRank: number | null = null;
  cityRank: number | null = null;
  city: string | null = null;
  milestones: number[] = [];
  claimedRewards: number[] = [];
}

export class SeasonEntry {
  rank: number = 0;
  points: number = 0;
  user: User = new User();
  city: string | null = null;
}

export class SeasonLeaderboard {
  sport: string = 'run';
  scope: string = 'city';
  weekId: string = '';
  startAt: string = '';
  endAt: string = '';
  city: string | null = null;
  entries: SeasonEntry[] = [];
  self: SeasonEntry | null = null;
}

export class LostItem {
  id: string = '';
  sport: string = 'run';
  event: string = '';
  areaM2: number = 0;
  counterPartyNickname: string = '';
  bbox: number[] = [];
  occurredAt: string = '';
  daysLeft: number = 0;
  read: boolean = false;
}

export class LostResponse {
  items: LostItem[] = [];
}

export class ChangeItem {
  id: string = '';
  type: string = 'gained';
  areaM2: number = 0;
  bbox: number[] = [];
  at: string = '';
  user: User = new User();
}

export class ChangesResponse {
  sport: string = 'run';
  since: string = '';
  items: ChangeItem[] = [];
}

export class OpponentEntry {
  user: User = new User();
  areaM2: number = 0;
  territoryCount: number = 0;
  updatedAt: string = '';
  bbox: number[] | null = null;
  diffM2: number = 0;
}

export class OpponentResponse {
  sport: string = 'run';
  radiusM: number = 5000;
  myAreaM2: number = 0;
  opponents: OpponentEntry[] = [];
}

export class BountyItem {
  id: string = '';
  title: string = '';
  description: string = '';
  progress: number = 0;
  target: number = 1;
  points: number = 20;
  completed: boolean = false;
}

export class BountyResponse {
  sport: string = 'run';
  dayKey: string = '';
  awarded: number = 0;
  bounties: BountyItem[] = [];
}

export class StampItem {
  id: string = '';
  name: string = '';
  description: string = '';
  earned: boolean = false;
}

export class EmblemItem {
  id: string = '';
  name: string = '';
  threshold: number = 0;
  unlocked: boolean = false;
}

export class PassportResponse {
  title: string = '见习制图师';
  earnedCount: number = 0;
  total: number = 16;
  stamps: StampItem[] = [];
  emblems: EmblemItem[] = [];
}

/** POST /notifications/read-all 的响应。 */
export class ReadAllNotificationsResponse {
  read: number = 0;
  unread: number = 0;
}

/** GET /sessions 的响应（分页）。 */
export class SessionListResponse {
  sessions: SessionSummary[] = [];
  hasMore: boolean = false;
  nextBefore: string | null = null;
}

/** POST /sessions/{id}/points 的请求体。 */
export class PointsUploadBody {
  startSeq: number = 0;
  points: TrackPoint[] = [];
}

/** 点上传响应。 */
export class PointsUploadResponse {
  accepted: number = 0;
  nextSeq: number = 0;
}

/** 会话开始响应。 */
export class SessionCreateResponse {
  session: SessionSummary = new SessionSummary();
}

/** POST /feedback 返回的反馈摘要。 */
export class FeedbackCreated {
  id: string = '';
  status: string = 'new';
  createdAt: string = '';
}

/** POST /feedback 的响应。 */
export class FeedbackResponse {
  feedback: FeedbackCreated = new FeedbackCreated();
}

/** 用户自己的反馈列表项。 */
export class FeedbackItem {
  id: string = '';
  type: string = 'issue';
  category: string = 'other';
  content: string = '';
  status: string = 'new';
  reply: string = '';
  createdAt: string = '';
  updatedAt: string = '';
  hasLogs: boolean = false;
  imageCount: number = 0;
}

/** 反馈处理进展中的一条事件。 */
export class FeedbackHistoryEvent {
  at: string = '';
  status: string = '';
  reply: string = '';
}

/** 用户反馈详情。 */
export class FeedbackDetail {
  id: string = '';
  type: string = 'issue';
  category: string = 'other';
  content: string = '';
  status: string = 'new';
  reply: string = '';
  history: FeedbackHistoryEvent[] = [];
  createdAt: string = '';
  updatedAt: string = '';
  appVersion: string = '';
  versionCode: number = 0;
  hasLogs: boolean = false;
  imageCount: number = 0;
}

/** GET /me/feedback 的响应。 */
export class FeedbackListResponse {
  items: FeedbackItem[] = [];
}

/** GET /me/feedback/{id} 的响应。 */
export class FeedbackDetailResponse {
  feedback: FeedbackDetail = new FeedbackDetail();
}

