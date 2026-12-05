import { ThemeTokens } from '../common/Theme';
import { ThemeService } from '../services/ThemeService';

/**
 * 2.1 液态滑块：圆点、填充、数字由同一个 progress 派生，同一帧变化。
 */
@Component
export struct LiquidSlider {
  @Prop @Watch('syncValue') value: number = 12;
  @Prop min: number = 6;
  @Prop max: number = 20;
  onChanged: (value: number) => void = (value: number) => {
  };

  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State private progress: number = 0.5;
  @State private trackWidth: number = 280;
  @State private dragging: boolean = false;
  @State private startValue: number = 12;

  aboutToAppear(): void {
    this.progress = this.toProgress(this.value);
    this.startValue = this.value;
  }

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private toProgress(value: number): number {
    if (this.max <= this.min) {
      return 0;
    }
    return Math.max(0, Math.min(1, (value - this.min) / (this.max - this.min)));
  }

  private toValue(progress: number): number {
    const raw = this.min + Math.round(progress * (this.max - this.min));
    return Math.max(this.min, Math.min(this.max, raw));
  }

  private syncValue(): void {
    if (this.dragging) {
      return;
    }
    const next = this.toProgress(this.value);
    if (Math.abs(next - this.progress) < 0.001) {
      return;
    }
    animateTo({ duration: 260, curve: Curve.EaseOut }, () => {
      this.progress = next;
    });
  }

  private commit(value: number): void {
    if (value !== this.value) {
      this.onChanged(value);
    }
  }

  private updateFromX(x: number): void {
    if (this.trackWidth <= 24) {
      return;
    }
    const p = Math.max(0, Math.min(1, x / this.trackWidth));
    this.progress = p;
    this.commit(this.toValue(p));
  }

  build() {
    Stack({ alignContent: Alignment.Start }) {
      Row()
        .width('100%')
        .height(4)
        .borderRadius(2)
        .backgroundColor(ThemeTokens.rgba(this.tokens().text, 0.12))
        .position({ x: 0, y: 20 })
      Row()
        .width(this.progress * this.trackWidth)
        .height(4)
        .borderRadius(2)
        .backgroundColor(this.tokens().isGlass() || this.tokens().isClay() ? this.tokens().accent : this.tokens().text)
        .position({ x: 0, y: 20 })
      Row()
        .width(24)
        .height(24)
        .borderRadius(12)
        .backgroundColor(this.tokens().surfaceRaised)
        .borderWidth(1)
        .borderColor(ThemeTokens.rgba(this.tokens().text, 0.12))
        .shadow({ radius: 6, color: ThemeTokens.rgba(this.tokens().text, 0.14), offsetX: 0, offsetY: 2 })
        .position({ x: this.progress * (this.trackWidth - 24), y: 10 })
      if (this.dragging) {
        Text(this.value.toString() + ' 个')
          .fontSize(12)
          .fontColor(this.tokens().surfaceRaised)
          .height(26)
          .padding({ left: 8, right: 8 })
          .borderRadius(13)
          .backgroundColor(this.tokens().text)
          .position({ x: Math.max(0, this.progress * (this.trackWidth - 24) - 16), y: -18 })
      }
    }
    .width('100%')
    .height(44)
    .onAreaChange((oldValue: Area, newValue: Area) => {
      const width = Number(newValue.width);
      if (width > 0) {
        this.trackWidth = width;
      }
    })
    .onClick((event: ClickEvent) => {
      this.updateFromX(event.x);
    })
    .gesture(
      PanGesture({ fingers: 1, direction: PanDirection.Horizontal, distance: 4 })
        .onActionStart(() => {
          this.dragging = true;
          this.startValue = this.value;
        })
        .onActionUpdate((event: GestureEvent) => {
          const p = Math.max(0, Math.min(1, this.toProgress(this.startValue) +
            event.offsetX / Math.max(1, this.trackWidth)));
          this.progress = p;
          this.commit(this.toValue(p));
        })
        .onActionEnd(() => {
          this.dragging = false;
        })
        .onActionCancel(() => {
          this.dragging = false;
        })
    )
    .accessibilityText('地图标签数量，' + this.value.toString() + ' 个')
    .accessibilityDescription('范围 ' + this.min.toString() + ' 到 ' + this.max.toString())
  }
}
