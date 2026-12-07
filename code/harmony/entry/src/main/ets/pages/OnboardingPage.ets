import { FontSize, Palette, Space } from '../common/Theme';
import { PrimaryButton } from '../components/PrimaryButton';
import { ThemeService } from '../services/ThemeService';

class OnboardingStep {
  eyebrow: string = '';
  title: string = '';
  body: string = '';

  constructor(eyebrow: string, title: string, body: string) {
    this.eyebrow = eyebrow;
    this.title = title;
    this.body = body;
  }
}

const STEPS: OnboardingStep[] = [
  new OnboardingStep('01 / 走出一条线',
    '你走过的路，会变成领地',
    '跑步、骑行、步行各有一张地图。打开定位，沿着路走一圈，闭合的范围会记在你的名下。'),
  new OnboardingStep('02 / 闭上一圈',
    '回到起点附近，盖一枚印',
    '运动中能看到还差多少米收口。闭合并通过校验后，结算会落下这一枚印，面积和边界都会留在地图上。'),
  new OnboardingStep('03 / 留下名字',
    '地图会记住你的名字',
    '领地可以命名、写进编年史，也会被别人覆盖、夺回。每一次结算，都是你在这座城市留下的一笔。')
];

/** UX 2.0 开场手册：登录前 3 屏，完成后写入 onboardingDone。 */
@Component
export struct OnboardingPage {
  @State step: number = 0;

  private isLast(): boolean {
    return this.step >= STEPS.length - 1;
  }

  private next(): void {
    if (this.isLast()) {
      AppStorage.setOrCreate<boolean>('onboardingDone', true);
      return;
    }
    this.step += 1;
  }

  @Builder
  stepDots() {
    Row({ space: 6 }) {
      ForEach(STEPS, (item: OnboardingStep, index: number) => {
        Column()
          .width(index === this.step ? 20 : 6)
          .height(6)
          .borderRadius(3)
          .backgroundColor(index === this.step ? ThemeService.tokens().text : ThemeService.tokens().line)
      }, (item: OnboardingStep) => item.eyebrow)
    }
    .width('100%')
    .justifyContent(FlexAlign.Center)
  }

  @Builder
  visual(step: OnboardingStep) {
    Stack({ alignContent: Alignment.Center }) {
      Column()
        .width(220)
        .height(220)
        .borderRadius(110)
        .backgroundColor(ThemeService.tokens().surfaceSunken)
      Column()
        .width(150)
        .height(150)
        .borderRadius(75)
        .borderWidth(2)
        .borderColor(ThemeService.tokens().run)
      Text(step.eyebrow.substring(0, 2))
        .fontSize(FontSize.HERO)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
    }
    .width('100%')
    .height(250)
  }

  build() {
    Column() {
      Row() {
        Text('圈地运动')
          .fontSize(FontSize.BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor(ThemeService.tokens().text)
        Blank()
        Text('跳过')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .height(40)
          .padding({ left: 8, right: 8 })
          .onClick(() => {
            AppStorage.setOrCreate<boolean>('onboardingDone', true);
          })
      }
      .width('100%')
      .height(52)

      Column({ space: Space.L }) {
        this.visual(STEPS[this.step])
        Text(STEPS[this.step].eyebrow)
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
        Text(STEPS[this.step].title)
          .fontSize(FontSize.DISPLAY)
          .fontWeight(FontWeight.Bold)
          .fontColor(ThemeService.tokens().text)
          .width('100%')
          .lineHeight(38)
        Text(STEPS[this.step].body)
          .fontSize(FontSize.SMALL)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
          .lineHeight(25)
        Blank()
        this.stepDots()
        PrimaryButton({
          label: this.isLast() ? '开始制图' : '下一步',
          fillColor: ThemeService.tokens().text,
          textColor: ThemeService.tokens().canvas,
          onTap: () => {
            this.next();
          }
        })
      }
      .width('100%')
      .layoutWeight(1)
      .padding({ top: Space.L, bottom: Space.XL })
    }
    .width('100%')
    .height('100%')
    .padding({ left: Space.PAGE, right: Space.PAGE })
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
