/** 轻量进程内事件总线，页面用它在服务层数据变化时刷新。 */
export class EventBus {
  private static handlers: Map<string, Array<(payload: string) => void>> =
    new Map<string, Array<(payload: string) => void>>();

  static on(event: string, handler: (payload: string) => void): void {
    const list = EventBus.handlers.get(event);
    if (list === undefined) {
      EventBus.handlers.set(event, [handler]);
    } else {
      list.push(handler);
    }
  }

  static off(event: string, handler: (payload: string) => void): void {
    const list = EventBus.handlers.get(event);
    if (list === undefined) {
      return;
    }
    const index = list.indexOf(handler);
    if (index >= 0) {
      list.splice(index, 1);
    }
    if (list.length === 0) {
      EventBus.handlers.delete(event);
    }
  }

  static emit(event: string, payload: string): void {
    const list = EventBus.handlers.get(event);
    if (list === undefined) {
      return;
    }
    const snapshot = list.slice();
    for (const handler of snapshot) {
      handler(payload);
    }
  }
}

/** 事件名常量，避免字符串写错。 */
export class Events {
  static readonly ME: string = 'me.changed';
  static readonly LAYERS: string = 'layers.changed';
  static readonly WORKOUT: string = 'workout.changed';
  static readonly TERRITORIES: string = 'territories.changed';
  static readonly NOTIFICATIONS: string = 'notifications.changed';
  static readonly SESSIONS: string = 'sessions.changed';
  static readonly TOAST: string = 'ui.toast';
  static readonly AUTH: string = 'auth.changed';
  static readonly CITY: string = 'city.changed';
  static readonly ROUTE: string = 'ui.route';
  static readonly NETWORK: string = 'net.changed';
  static readonly APP_FOREGROUND: string = 'app.foreground';
}
