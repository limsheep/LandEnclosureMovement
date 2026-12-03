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
