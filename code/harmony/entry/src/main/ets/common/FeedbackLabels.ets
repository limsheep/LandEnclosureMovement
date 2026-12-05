import { ThemeTokens } from './Theme';

/** 反馈状态 / 类型 / 分类的统一文案。 */
export class FeedbackLabels {
  static status(status: string): string {
    if (status === 'in_progress') {
      return '处理中';
    }
    if (status === 'resolved') {
      return '已解决';
    }
    if (status === 'closed') {
      return '已关闭';
    }
    return '待处理';
  }

  static statusColor(status: string, tokens: ThemeTokens): string {
    if (status === 'in_progress') {
      return tokens.accent;
    }
    if (status === 'resolved') {
      return tokens.ride;
    }
    if (status === 'closed') {
      return tokens.textSecondary;
    }
    return tokens.run;
  }

  static type(type: string): string {
    return type === 'suggestion' ? '建议' : '问题';
  }

  static category(category: string): string {
    switch (category) {
      case 'login':
        return '登录';
      case 'location':
        return '定位';
      case 'map':
        return '地图';
      case 'settlement':
        return '结算';
      case 'record':
        return '记录';
      case 'performance':
        return '性能';
      case 'account':
        return '账号';
      default:
        return '其他';
    }
  }

  /** ISO 时间转成本地可读的 YYYY-MM-DD HH:mm。 */
  static time(iso: string): string {
    if (iso.length < 16) {
      return iso;
    }
    return iso.substring(0, 16).replace('T', ' ');
  }
}
