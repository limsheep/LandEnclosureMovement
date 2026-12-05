import { promptAction } from '@kit.ArkUI';
import { Copy } from '../common/Copy';
import { Palette } from '../common/Theme';
import { ApiClient } from '../services/ApiClient';
import { AppStore } from '../services/AppStore';
import { AuthService } from '../services/AuthService';
import { LocalDb } from '../services/LocalDb';
import { Nav } from '../services/Nav';
import { Logger } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'DeleteAccountPage';
/** 按住时长（UX 5.9：按住 2 秒）。 */
const HOLD_MS: number = 2000;
const TICK_MS: number = 50;

/** UX 5.9 的三句后果。 */
function consequences(): string[] {
  return [
    '三层领地都会释放为无主',
    '运动记录和账本会删除',
    '榜单上不再出现你'
  ];
}

/** 注销账号（UX 5.9 / PRD 7.5）。按住 2 秒再二次确认。 */
@Component
export struct DeleteAccountPage {
  @State pressing: boolean = false;
  @State progress: number = 0;
  @State deleting: boolean = false;
  private timerId: number = -1;
  private startedAtMs: number = 0;
  private items: string[] = consequences();

  aboutToDisappear(): void {
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.timerId >= 0) {
      clearInterval(this.timerId);
      this.timerId = -1;
    }
  }

  private startHold(): void {
    if (this.deleting || this.timerId >= 0) {
      return;
    }
    this.pressing = true;
    this.progress = 0;
    this.startedAtMs = Date.now();
    this.timerId = setInterval(() => {
      const elapsed = Date.now() - this.startedAtMs;
      if (elapsed >= HOLD_MS) {
        this.stopTimer();
        this.pressing = false;
        this.progress = 0;
        this.confirmDelete();
        return;
      }
      this.progress = Math.round(elapsed / HOLD_MS * 100);
    }, TICK_MS);
  }

  private cancelHold(): void {
    this.stopTimer();
    this.pressing = false;
    this.progress = 0;
  }

  private holdLabel(): string {
    if (!this.pressing) {
      return '注销账号';
    }
    const remainMs = HOLD_MS * (100 - this.progress) / 100;
    const seconds = (remainMs / 1000).toFixed(1);
    return '继续按住 ' + seconds + ' 秒';
  }

  private toast(message: string): void {
    try {
      const options: promptAction.ShowToastOptions = { message: message };
      this.getUIContext().getPromptAction().showToast(options);
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  private confirmDelete(): void {
    if (this.deleting) {
      return;
    }
    AlertDialog.show({
      title: '确认注销账号',
      message: Copy.deleteAccountHint(),
      autoCancel: true,
      alignment: DialogAlignment.Center,
      primaryButton: {
        value: '取消',
        action: () => {
        }
      },
      secondaryButton: {
        value: '注销',
        fontColor: ThemeService.tokens().danger,
        action: () => {
          this.remove();
        }
      }
    });
  }

  private remove(): void {
    const run = async (): Promise<void> => {
      this.deleting = true;
      const user = AppStore.get().user;
      const userId = user === null ? '' : user.id;
      try {
        await ApiClient.get().deleteAccount();
        if (userId.length > 0) {
          await LocalDb.get().wipeUser(userId);
        }
        await AuthService.get().logout();
      } catch (error) {
        this.deleting = false;
        Logger.error(TAG, 'deleteAccount failed ' + JSON.stringify(error));
        this.toast('注销没有完成，请稍后重试');
        return;
      }
      Nav.clearToRoot();
    };
    run();
  }

  @Builder
  titleBar() {
    Row() {
      Text('‹')
        .fontSize(26)
        .fontColor(ThemeService.tokens().text)
        .width(40)
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          Nav.pop();
        })
      Text('注销账号')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  consequenceRow(text: string) {
    Row({ space: 12 }) {
      Circle({ width: 6, height: 6 })
        .fill(ThemeService.tokens().danger)
        .margin({ top: 8 })
      Text(text)
        .fontSize(16)
        .fontColor(ThemeService.tokens().text)
        .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()

        Scroll() {
          Column({ space: 16 }) {
            Text('注销会把现在的领地、记录和成绩都处理掉，无法恢复。')
              .fontSize(13)
              .fontColor(ThemeService.tokens().textSecondary)
              .width('100%')
              .lineHeight(22)

            Column({ space: 12 }) {
              ForEach(this.items, (text: string) => {
                this.consequenceRow(text)
              }, (text: string) => text)
            }
            .width('100%')
            .padding(16)
            .borderRadius(12)
            .backgroundColor(ThemeService.tokens().surface)
            .borderWidth(1)
            .borderColor(ThemeService.tokens().line)
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
          .padding({ left: 16, right: 16, top: 8, bottom: 24 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)

        Column({ space: 8 }) {
          Button(this.holdLabel())
            .type(ButtonType.Normal)
            .width('100%')
            .height(48)
            .borderRadius(24)
            .fontSize(16)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.pressing ? ThemeService.tokens().onRun : ThemeService.tokens().danger)
            .backgroundColor(this.pressing ? ThemeService.tokens().danger : Color.Transparent)
            .borderWidth(1)
            .borderColor(ThemeService.tokens().danger)
            .enabled(!this.deleting)
            .opacity(this.deleting ? 0.4 : 1)
            .stateEffect(false)
            .onTouch((event: TouchEvent) => {
              if (event.type === TouchType.Down) {
                this.startHold();
              } else if (event.type === TouchType.Up || event.type === TouchType.Cancel) {
                this.cancelHold();
              }
            })

          Text('按住 2 秒后确认')
            .fontSize(12)
            .fontColor(ThemeService.tokens().textSecondary)
            .width('100%')
            .textAlign(TextAlign.Center)
        }
        .width('100%')
        .padding({ left: 16, right: 16, bottom: 16 })
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
