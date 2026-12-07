import { Sport } from '../common/Types';
import { MotionEngine } from '../common/MotionEngine';
import { Motion22 } from '../common/DesignTokens';
import { ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

/**
 * 2.1 弹性开关：小圆点拖动时先拉长，到位后缩回。
 * 不依赖系统 Toggle，保证三主题与减少动效一致。
 */
@Component
export struct ElasticSwitch {
  @Prop @Watch('syncOn') isOn: boolean = false;
  onChanged: (value: boolean) => void = (value: boolean) => {
  };

  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State private progress: number = 0;
  @State private stretch: number = 1;
  @State private scaleY: number = 1;
  @State private dragging: boolean = false;
  private startProgress: number = 0;
  private moved: boolean = false;

  aboutToAppear(): void {
    this.progress = this.isOn ? 1 : 0;
  }

  private syncOn(): void {
    if (this.dragging) {
      return;
    }
    animateTo({
      duration: ThemeService.reduceMotion() ? Motion22.FAST : Motion22.MEDIUM,
      curve: MotionEngine.toggleCurve()
    }, () => {
      this.progress = this.isOn ? 1 : 0;
      this.stretch = 1;
      this.scaleY = 1;
    });
  }

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private trackOn(t: ThemeTokens): string {
    return t.isGlass() ? t.accent : t.text;
  }

  private commit(target: number): void {
    const next = target >= 1;
    animateTo({
      duration: ThemeService.reduceMotion() ? Motion22.FAST : Motion22.SLOW,
      curve: MotionEngine.toggleCurve()
    }, () => {
      this.progress = target;
      this.stretch = 1;
      this.scaleY = 1;
    });
    if (next !== this.isOn) {
      this.onChanged(next);
    }
  }

  private beginDrag(): void {
    this.dragging = true;
    this.moved = false;
    this.startProgress = this.progress;
  }

  private updateDrag(dx: number): void {
    const next = Math.max(0, Math.min(1, this.startProgress + dx / 18));
    this.progress = next;
    const k = Math.sin(Math.PI * next);
    this.stretch = ThemeService.reduceMotion() ? 1 : 1 + 0.18 * k;
    this.scaleY = ThemeService.reduceMotion() ? 1 : 1 - 0.08 * k;
    this.moved = true;
  }

  private endDrag(): void {
    this.dragging = false;
    this.commit(this.progress >= 0.5 ? 1 : 0);
  }

  build() {
    Stack({ alignContent: Alignment.Start }) {
      Row()
        .width(44)
        .height(26)
        .borderRadius(13)
        .backgroundColor(this.progress > 0.5 ? this.trackOn(this.tokens()) : ThemeTokens.rgba(this.tokens().text, 0.16))
        .borderWidth(this.tokens().isGlass() ? 1 : 0)
        .borderColor(this.tokens().isGlass() ? this.tokens().glassBorder : '#00000000')
      Row()
        .width(22)
        .height(22)
        .borderRadius(11)
        .backgroundColor(this.tokens().surfaceRaised)
        .borderWidth(1)
        .borderColor(ThemeTokens.rgba(this.tokens().text, 0.10))
        .shadow({ radius: 4, color: ThemeTokens.rgba(this.tokens().text, 0.16), offsetX: 0, offsetY: 1 })
        .margin({ left: 2 })
        .translate({ x: 18 * this.progress })
        .scale({ x: this.stretch, y: this.scaleY })
    }
    .width(44)
    .height(44)
    .padding({ top: 9, bottom: 9 })
    .clip(false)
    .accessibilityText('开关，' + (this.isOn ? '开' : '关'))
    .accessibilityLevel('yes')
    .onClick(() => {
      if (!this.moved) {
        this.commit(this.isOn ? 0 : 1);
      }
      this.moved = false;
    })
    .gesture(
      PanGesture({ fingers: 1, direction: PanDirection.Horizontal, distance: 4 })
        .onActionStart(() => {
          this.beginDrag();
        })
        .onActionUpdate((event: GestureEvent) => {
          this.updateDrag(event.offsetX);
        })
        .onActionEnd(() => {
          this.endDrag();
        })
        .onActionCancel(() => {
          this.dragging = false;
          this.commit(this.isOn ? 1 : 0);
        })
    )
  }
}
