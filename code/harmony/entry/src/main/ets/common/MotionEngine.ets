import curves from '@ohos.curves';
import { Motion22 } from './DesignTokens';

/**
 * 2.2 统一动效入口。
 *
 * 组件不再各自写 spring 参数和时长，只从这里取。这样“按压 / 开关 / 温和”
 * 三种手感在所有页面保持一致，减少动效时也只需改一处。
 */
export class MotionEngine {
  /** 按压回弹：响应快、阻尼高，松手不过冲。 */
  static pressCurve() {
    return curves.springMotion(Motion22.PRESS_RESPONSE, Motion22.PRESS_DAMPING);
  }

  /** 开关落位：略软，允许 1.18 的拉伸回收。 */
  static toggleCurve() {
    return curves.springMotion(Motion22.TOGGLE_RESPONSE, Motion22.TOGGLE_DAMPING);
  }

  /** 温和位移：卡片、面板、共享元素。 */
  static gentleCurve() {
    return curves.springMotion(Motion22.GENTLE_RESPONSE, Motion22.GENTLE_DAMPING);
  }

  /** 列表逐项入场延迟，最多 6 项，避免长尾。 */
  static stagger(index: number): number {
    return Math.min(Math.max(index, 0), 5) * Motion22.STAGGER;
  }

  /** 退出比入场快 30%，不拖泥带水。 */
  static exitDuration(enterDuration: number): number {
    return Math.round(enterDuration * Motion22.EXIT_RATIO);
  }
}
