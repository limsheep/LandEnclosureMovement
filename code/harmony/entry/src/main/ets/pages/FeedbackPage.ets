import { promptAction } from '@kit.ArkUI';
import { AppError, Logger } from '../utils/Logger';
import { FeedbackService } from '../services/FeedbackService';
import { Nav } from '../services/Nav';
import { Palette, Space } from '../common/Theme';
import { PrimaryButton } from '../components/PrimaryButton';

const TAG: string = 'FeedbackPage';

class FeedbackCategory {
  key: string = 'other';
  label: string = '其他';

  constructor(key: string, label: string) {
    this.key = key;
    this.label = label;
  }
}

const CATEGORIES: FeedbackCategory[] = [
  new FeedbackCategory('login', '登录'),
  new FeedbackCategory('location', '定位'),
  new FeedbackCategory('map', '地图'),
  new FeedbackCategory('settlement', '结算'),
  new FeedbackCategory('other', '其他')
];

/**
 * 问题与建议：反馈内容 + 设备/版本信息 + 最近应用日志。
 * 日志来自 Logger 的进程内环形缓冲，不依赖系统 hilog 读取权限。
 */
@Component
export struct FeedbackPage {
  @State type: string = 'issue';
  @State category: string = 'other';
  @State content: string = '';
  @State contact: string = '';
  @State includeLogs: boolean = true;
  @State submitting: boolean = false;
  @State showLogs: boolean = false;
  @State submitted: boolean = false;
  @State submittedId: string = '';

  /** 打开页面时回填上次成功提交的联系方式，省得每次重敲。 */
  aboutToAppear(): void {
    const saved = AppStorage.get<string>('feedback.contact');
    if (saved !== undefined && saved.length > 0) {
      this.contact = saved;
    }
  }

  private toast(message: string): void {
    try {
      this.getUIContext().getPromptAction().showToast({ message: message, duration: 2000 });
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  private categoryLabel(): string {
    for (const item of CATEGORIES) {
      if (item.key === this.category) {
        return item.label;
      }
    }
    return '其他';
  }

  private canSubmit(): boolean {
    return !this.submitting && this.content.trim().length >= 5;
  }

  private async submit(): Promise<void> {
    if (!this.canSubmit()) {
      this.toast('请至少写 5 个字');
      return;
    }
    this.submitting = true;
    try {
      const result = await FeedbackService.get().submit(
        this.type, this.category, this.content, this.contact, this.includeLogs);
      this.submittedId = result.id;
      this.submitted = true;
      // 只记成功提交的那次：失败的内容下次不该自动带出来。
      AppStorage.setOrCreate<string>('feedback.contact', this.contact.trim());
    } catch (error) {
      let message = '反馈没有提交，请稍后再试';
      if (error instanceof AppError) {
        message = error.message;
      }
      Logger.warn(TAG, 'submit failed');
      this.toast(message);
    } finally {
      this.submitting = false;
    }
  }

  @Builder
  titleBar() {
    Row() {
      Text('‹')
        .fontSize(26)
        .fontColor($r('app.color.ink'))
        .width(40)
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          Nav.pop();
        })
      Text('问题与建议')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
        .margin({ left: 4 })
      Blank()
      Text('我的反馈')
        .fontSize(13)
        .fontColor($r('app.color.ink_secondary'))
        .height(40)
        .padding({ left: 8, right: 8 })
        .onClick(() => {
          Nav.push(Nav.FEEDBACK_HISTORY);
        })
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  typeSwitch() {
    Row() {
      Text('问题')
        .fontSize(14)
        .fontWeight(this.type === 'issue' ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.type === 'issue' ? Palette.WHITE : $r('app.color.ink'))
        .layoutWeight(1)
        .height(38)
        .textAlign(TextAlign.Center)
        .borderRadius(10)
        .backgroundColor(this.type === 'issue' ? Palette.INK : Color.Transparent)
        .onClick(() => {
          this.type = 'issue';
        })
      Text('建议')
        .fontSize(14)
        .fontWeight(this.type === 'suggestion' ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.type === 'suggestion' ? Palette.WHITE : $r('app.color.ink'))
        .layoutWeight(1)
        .height(38)
        .textAlign(TextAlign.Center)
        .borderRadius(10)
        .backgroundColor(this.type === 'suggestion' ? Palette.INK : Color.Transparent)
        .onClick(() => {
          this.type = 'suggestion';
        })
    }
    .width('100%')
    .height(42)
    .padding(2)
    .borderRadius(12)
    .backgroundColor($r('app.color.line'))
  }

  @Builder
  categoryRow() {
    Row({ space: 6 }) {
      ForEach(CATEGORIES, (item: FeedbackCategory) => {
        Text(item.label)
          .fontSize(13)
          .fontColor(this.category === item.key ? Palette.WHITE : $r('app.color.ink_secondary'))
          .height(32)
          .layoutWeight(1)
          .textAlign(TextAlign.Center)
          .borderRadius(8)
          .backgroundColor(this.category === item.key ? Palette.INK : $r('app.color.line'))
          .onClick(() => {
            this.category = item.key;
          })
      }, (item: FeedbackCategory) => item.key)
    }
    .width('100%')
  }

  @Builder
  logPanel() {
    Column({ space: 8 }) {
      Row() {
        Text('将附带的日志（最近 ' + FeedbackService.get().logLineCount() + ' 行）')
          .fontSize(13)
          .fontColor($r('app.color.ink'))
        Blank()
        Text(this.showLogs ? '收起' : '查看')
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))
          .onClick(() => {
            this.showLogs = !this.showLogs;
          })
      }
      .width('100%')
      if (this.showLogs) {
        Scroll() {
          Text(FeedbackService.get().logPreview().length > 0
            ? FeedbackService.get().logPreview()
            : '还没有日志。')
            .fontSize(10)
            .fontColor($r('app.color.ink_secondary'))
            .width('100%')
            .lineHeight(15)
            .textAlign(TextAlign.Start)
        }
        .width('100%')
        .height(180)
        .padding(8)
        .borderRadius(8)
        .backgroundColor($r('app.color.paper'))
        .scrollBar(BarState.Auto)
      }
    }
    .width('100%')
    .padding(12)
    .borderRadius(12)
    .backgroundColor($r('app.color.sheet'))
  }

  @Builder
  form() {
    Column({ space: 16 }) {
      this.typeSwitch()

      Column({ space: 8 }) {
        Text('类型')
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))
          .width('100%')
        this.categoryRow()
      }
      .width('100%')

      Column({ space: 6 }) {
        Text('具体描述')
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))
          .width('100%')
        TextArea({ placeholder: '例如：骑行开始时地图白屏；定位停在景明公寓……', text: this.content })
          .fontSize(14)
          .fontColor($r('app.color.ink'))
          .height(150)
          .padding(12)
          .borderRadius(10)
          .backgroundColor($r('app.color.sheet'))
          .onChange((value: string) => {
            this.content = value;
          })
        Text(this.content.length + '/2000')
          .fontSize(11)
          .fontColor($r('app.color.ink_secondary'))
          .width('100%')
          .textAlign(TextAlign.End)
      }
      .width('100%')

      Column({ space: 6 }) {
        Text('联系方式（选填）')
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))
          .width('100%')
        TextInput({ placeholder: '手机号或邮箱，方便我们回访', text: this.contact })
          .fontSize(14)
          .fontColor($r('app.color.ink'))
          .height(44)
          .padding({ left: 12, right: 12 })
          .borderRadius(10)
          .backgroundColor($r('app.color.sheet'))
          .onChange((value: string) => {
            this.contact = value;
          })
      }
      .width('100%')

      Row() {
        Column({ space: 2 }) {
          Text('附带最近应用日志')
            .fontSize(14)
            .fontColor($r('app.color.ink'))
          Text('只用于定位问题，不含账号密码')
            .fontSize(11)
            .fontColor($r('app.color.ink_secondary'))
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        Toggle({ type: ToggleType.Switch, isOn: this.includeLogs })
          .onChange((isOn: boolean) => {
            this.includeLogs = isOn;
          })
      }
      .width('100%')

      if (this.includeLogs) {
        this.logPanel()
      }

      Text('版本 ' + FeedbackService.get().versionLabel() + ' · ' +
        FeedbackService.get().deviceLabel())
        .fontSize(11)
        .fontColor($r('app.color.ink_secondary'))
        .width('100%')
        .textAlign(TextAlign.Center)

      PrimaryButton({
        label: this.submitting ? '正在提交…' : '提交反馈',
        isEnabled: this.canSubmit(),
        fillColor: Palette.INK,
        textColor: Palette.WHITE,
        onTap: () => {
          this.submit();
        }
      })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 8, bottom: 24 })
  }

  @Builder
  successView() {
    Column({ space: 16 }) {
      Text('已收到')
        .fontSize(26)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
      Text('感谢反馈。我们会在后台查看内容、版本和日志。')
        .fontSize(14)
        .fontColor($r('app.color.ink_secondary'))
        .textAlign(TextAlign.Center)
      Text('反馈编号 ' + this.submittedId.substring(0, 8))
        .fontSize(12)
        .fontColor($r('app.color.ink_secondary'))
      Text('查看处理进展')
        .fontSize(14)
        .fontColor($r('app.color.ink'))
        .height(40)
        .onClick(() => {
          Nav.push(Nav.FEEDBACK_HISTORY);
        })
      PrimaryButton({
        label: '返回',
        fillColor: Palette.INK,
        textColor: Palette.WHITE,
        onTap: () => {
          Nav.pop();
        }
      })
    }
    .width('100%')
    .layoutWeight(1)
    .justifyContent(FlexAlign.Center)
    .padding(24)
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()
        if (this.submitted) {
          this.successView()
        } else {
          Scroll() {
            this.form()
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor($r('app.color.paper'))
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
  }
}
