import Animator, { AnimatorOptions, AnimatorResult } from '@ohos.animator';
import { Format } from '../common/Format';
import { ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

/**
 * 2.1 缓动数字：600ms 先快后慢，最终值精确。
 * 使用帧同步 Animator，不用 setInterval。
 */
@Component
export struct RollingNumber {
  @Prop @Watch('onValueChanged') value: number = 0;
  @Prop fontSize: number = 32;
  @Prop color: string = '';
  @Prop suffix: string = '';
  @Prop signed: boolean = false;
  @Prop plain: boolean = false;

  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State private display: number = 0;
  private animator: AnimatorResult | null = null;
  private from: number = 0;
  private target: number = 0;

  aboutToAppear(): void {
    this.display = this.value;
    this.from = this.value;
    this.target = this.value;
  }

  aboutToDisappear(): void {
    if (this.animator !== null) {
      this.animator.cancel();
      this.animator = null;
    }
  }

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private onValueChanged(): void {
    const next = this.value;
    if (next === this.target) {
      return;
    }
    this.from = this.display;
    this.target = next;
    const distance = next - this.from;
    if (ThemeService.reduceMotion() || Math.abs(distance) < 0.5) {
      this.display = next;
      return;
    }
    if (this.animator !== null) {
      this.animator.cancel();
      this.animator = null;
    }
    const options: AnimatorOptions = {
      duration: 600,
      easing: 'extreme-deceleration',
      delay: 0,
      fill: 'forwards',
      direction: 'normal',
      iterations: 1,
      begin: 0,
      end: 1
    };
    this.animator = Animator.create(options);
    this.animator.onFrame = (progress: number) => {
      const eased = 1 - Math.pow(1 - progress, 3);
      this.display = this.from + distance * eased;
    };
    this.animator.onFinish = () => {
      this.display = next;
      this.animator = null;
    };
    this.animator.play();
  }

  private text(): string {
    if (this.plain) {
      return Math.round(this.display).toString() + this.suffix;
    }
    if (this.signed) {
      return Format.signedArea(Math.round(this.display)) + this.suffix;
    }
    return Format.area(Math.round(this.display)) + this.suffix;
  }

  build() {
    Text(this.text())
      .fontSize(this.fontSize)
      .fontWeight(FontWeight.Bold)
      .fontColor(this.color.length > 0 ? this.color : this.tokens().text)
      .accessibilityText(this.text())
  }
}
