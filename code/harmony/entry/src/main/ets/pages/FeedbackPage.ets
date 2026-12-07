import { promptAction } from '@kit.ArkUI';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { AppError, Logger } from '../utils/Logger';
import { FeedbackImageDraft, FeedbackService } from '../services/FeedbackService';
import { Nav } from '../services/Nav';
import { FontSize, Palette, Space } from '../common/Theme';
import { PrimaryButton } from '../components/PrimaryButton';
import { ElasticSwitch } from '../components/ElasticSwitch';
import { BackButton } from '../components/BackButton';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'FeedbackPage';
/** 一张截图在表单里的显示尺寸（vp）。 */
const SHOT_SIZE: number = 72;
const MAX_IMAGES: number = 3;

function isPickCancel(error: Object): boolean {
  const text = JSON.stringify(error).toLowerCase();
  return text.includes('cancel') || text.includes('取消') || text.includes('13900012');
}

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
  /** 已选中的截图（压缩后的 base64 + 本地 URI 预览）。 */
  @State images: FeedbackImageDraft[] = [];
  @State picking: boolean = false;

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
    return !this.submitting && !this.picking && this.content.trim().length >= 5;
  }

  /** 从相册选图：压到长边 1280 的 JPEG，最多 3 张。 */
  private pickImages(): void {
    if (this.picking || this.submitting) {
      return;
    }
    const remaining = MAX_IMAGES - this.images.length;
    if (remaining <= 0) {
      this.toast('最多 3 张截图');
      return;
    }
    const run = async (): Promise<void> => {
      this.picking = true;
      try {
        const options = new photoAccessHelper.PhotoSelectOptions();
        options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
        options.maxSelectNumber = remaining;
        const result = await new photoAccessHelper.PhotoViewPicker().select(options);
        for (const uri of result.photoUris) {
          if (this.images.length >= MAX_IMAGES) {
            break;
          }
          try {
            const draft = await FeedbackService.get().encodeScreenshot(uri);
            this.images = this.images.concat([draft]);
          } catch (error) {
            Logger.warn(TAG, 'encode image failed ' + JSON.stringify(error));
            this.toast('有图片读不出来，已跳过');
          }
        }
      } catch (error) {
        Logger.warn(TAG, 'pick images failed ' + JSON.stringify(error));
        if (!isPickCancel(error)) {
          this.toast('没有添加截图');
        }
      } finally {
        this.picking = false;
      }
    };
    run();
  }

  private removeImage(index: number): void {
    const next: FeedbackImageDraft[] = [];
    for (let i = 0; i < this.images.length; i++) {
      if (i !== index) {
        next.push(this.images[i]);
      }
    }
    this.images = next;
  }

  private async submit(): Promise<void> {
    if (!this.canSubmit()) {
      this.toast('请至少写 5 个字');
      return;
    }
    this.submitting = true;
    try {
      const result = await FeedbackService.get().submit(
        this.type, this.category, this.content, this.contact, this.includeLogs, this.images);
      this.submittedId = result.id;
      this.submitted = true;
      this.images = [];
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
      BackButton()
      Text('问题与建议')
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .margin({ left: 4 })
      Blank()
      Text('我的反馈')
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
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
        .fontSize(FontSize.SMALL)
        .fontWeight(this.type === 'issue' ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.type === 'issue' ? ThemeService.tokens().canvas : ThemeService.tokens().text)
        .layoutWeight(1)
        .height(38)
        .textAlign(TextAlign.Center)
        .borderRadius(10)
        .backgroundColor(this.type === 'issue' ? ThemeService.tokens().text : Color.Transparent)
        .onClick(() => {
          this.type = 'issue';
        })
      Text('建议')
        .fontSize(FontSize.SMALL)
        .fontWeight(this.type === 'suggestion' ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.type === 'suggestion' ? ThemeService.tokens().canvas : ThemeService.tokens().text)
        .layoutWeight(1)
        .height(38)
        .textAlign(TextAlign.Center)
        .borderRadius(10)
        .backgroundColor(this.type === 'suggestion' ? ThemeService.tokens().text : Color.Transparent)
        .onClick(() => {
          this.type = 'suggestion';
        })
    }
    .width('100%')
    .height(42)
    .padding(2)
    .borderRadius(12)
    .backgroundColor(ThemeService.tokens().line)
  }

  @Builder
  categoryRow() {
    Row({ space: 6 }) {
      ForEach(CATEGORIES, (item: FeedbackCategory) => {
        Text(item.label)
          .fontSize(FontSize.CAPTION)
          .fontColor(this.category === item.key ? ThemeService.tokens().canvas : ThemeService.tokens().textSecondary)
          .height(32)
          .layoutWeight(1)
          .textAlign(TextAlign.Center)
          .borderRadius(8)
          .backgroundColor(this.category === item.key ? ThemeService.tokens().text : ThemeService.tokens().line)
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
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().text)
        Blank()
        Text(this.showLogs ? '收起' : '查看')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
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
            .fontSize(FontSize.MICRO)
            .fontColor(ThemeService.tokens().textSecondary)
            .width('100%')
            .lineHeight(15)
            .textAlign(TextAlign.Start)
        }
        .width('100%')
        .height(180)
        .padding(8)
        .borderRadius(8)
        .backgroundColor(ThemeService.tokens().canvas)
        .scrollBar(BarState.Auto)
      }
    }
    .width('100%')
    .padding(12)
    .borderRadius(12)
    .backgroundColor(ThemeService.tokens().surface)
  }

  @Builder
  form() {
    Column({ space: 16 }) {
      this.typeSwitch()

      Column({ space: 8 }) {
        Text('类型')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
        this.categoryRow()
      }
      .width('100%')

      Column({ space: 6 }) {
        Text('具体描述')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
        TextArea({ placeholder: '例如：骑行开始时地图白屏；定位停在景明公寓……', text: this.content })
          .fontSize(FontSize.SMALL)
          .fontColor(ThemeService.tokens().text)
          .height(150)
          .padding(12)
          .borderRadius(10)
          .backgroundColor(ThemeService.tokens().surface)
          .onChange((value: string) => {
            this.content = value;
          })
        Text(this.content.length + '/2000')
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
          .textAlign(TextAlign.End)
      }
      .width('100%')

      Column({ space: 6 }) {
        Text('联系方式（选填）')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
        TextInput({ placeholder: '手机号或邮箱，方便我们回访', text: this.contact })
          .fontSize(FontSize.SMALL)
          .fontColor(ThemeService.tokens().text)
          .height(44)
          .padding({ left: 12, right: 12 })
          .borderRadius(10)
          .backgroundColor(ThemeService.tokens().surface)
          .onChange((value: string) => {
            this.contact = value;
          })
      }
      .width('100%')

      Column({ space: 8 }) {
        Row() {
          Text('截图（选填，最多 3 张）')
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().textSecondary)
          Blank()
          if (this.images.length > 0) {
            Text('已选 ' + this.images.length.toString() + '/3')
              .fontSize(FontSize.MICRO)
              .fontColor(ThemeService.tokens().textSecondary)
          }
        }
        .width('100%')

        Row({ space: 8 }) {
          ForEach(this.images, (item: FeedbackImageDraft, index: number) => {
            Stack({ alignContent: Alignment.TopEnd }) {
              Image(item.uri)
                .width(SHOT_SIZE)
                .height(SHOT_SIZE)
                .borderRadius(8)
                .objectFit(ImageFit.Cover)
                .backgroundColor(ThemeService.tokens().line)
              Text('×')
                .fontSize(FontSize.CAPTION)
                .fontColor(ThemeService.tokens().canvas)
                .width(20)
                .height(20)
                .textAlign(TextAlign.Center)
                .borderRadius(10)
                .backgroundColor(ThemeService.tokens().text)
                .onClick(() => {
                  this.removeImage(index);
                })
            }
            .width(SHOT_SIZE)
            .height(SHOT_SIZE)
          }, (item: FeedbackImageDraft, index: number) => item.uri + ':' + index.toString())

          if (this.images.length < MAX_IMAGES) {
            Column({ space: 2 }) {
              Text(this.picking ? '…' : '＋')
                .fontSize(FontSize.TITLE)
                .fontColor(ThemeService.tokens().textSecondary)
              Text(this.picking ? '处理中' : '添加')
                .fontSize(FontSize.MICRO)
                .fontColor(ThemeService.tokens().textSecondary)
            }
            .width(SHOT_SIZE)
            .height(SHOT_SIZE)
            .justifyContent(FlexAlign.Center)
            .borderRadius(8)
            .backgroundColor(ThemeService.tokens().surface)
            .borderWidth(1)
            .borderColor(ThemeService.tokens().line)
            .borderStyle(BorderStyle.Dashed)
            .onClick(() => {
              this.pickImages();
            })
          }
        }
        .width('100%')

        Text('截图会压到长边 1280 再上传，不会带原图')
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
      }
      .width('100%')

      Row() {
        Column({ space: 2 }) {
          Text('附带最近应用日志')
            .fontSize(FontSize.SMALL)
            .fontColor(ThemeService.tokens().text)
          Text('只用于定位问题，不含账号密码')
            .fontSize(FontSize.MICRO)
            .fontColor(ThemeService.tokens().textSecondary)
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        ElasticSwitch({
          isOn: this.includeLogs,
          onChanged: (isOn: boolean) => {
            this.includeLogs = isOn;
          }
        })
      }
      .width('100%')

      if (this.includeLogs) {
        this.logPanel()
      }

      Text('版本 ' + FeedbackService.get().versionLabel() + ' · ' +
        FeedbackService.get().deviceLabel())
        .fontSize(FontSize.MICRO)
        .fontColor(ThemeService.tokens().textSecondary)
        .width('100%')
        .textAlign(TextAlign.Center)

      PrimaryButton({
        label: this.submitting ? '正在提交…' : '提交反馈',
        isEnabled: this.canSubmit(),
        fillColor: ThemeService.tokens().text,
        textColor: ThemeService.tokens().canvas,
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
        .fontSize(FontSize.DISPLAY)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
      Text('感谢反馈。我们会在后台查看内容、版本和日志。')
        .fontSize(FontSize.SMALL)
        .fontColor(ThemeService.tokens().textSecondary)
        .textAlign(TextAlign.Center)
      Text('反馈编号 ' + this.submittedId.substring(0, 8))
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
      Text('查看处理进展')
        .fontSize(FontSize.SMALL)
        .fontColor(ThemeService.tokens().text)
        .height(40)
        .onClick(() => {
          Nav.push(Nav.FEEDBACK_HISTORY);
        })
      PrimaryButton({
        label: '返回',
        fillColor: ThemeService.tokens().text,
        textColor: ThemeService.tokens().canvas,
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
      .backgroundColor(ThemeService.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
