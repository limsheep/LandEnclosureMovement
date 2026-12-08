import { common } from '@kit.AbilityKit';
import { AppConfig } from '../services/Config';
import { AuthService } from '../services/AuthService';
import { Copy } from '../common/Copy';
import { FontSize, Palette, Space } from '../common/Theme';
import { PrimaryButton } from '../components/PrimaryButton';
import { AppError, Logger } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'LoginPage';

/**
 * 登录页。放在 Index 的 Navigation 内容里，不是 @Entry。
 * 登录成功后由 AuthService 写 AppStore，Index 监听 Events.AUTH 切到 HomePage。
 */
@Component
export struct LoginPage {
  @State loggingIn: boolean = false;
  @State showDevDialog: boolean = false;
  @State devNickname: string = '';
  @State devBusy: boolean = false;

  private toast(message: string): void {
    try {
      // 登录失败给的是整句原因，2 秒读不完，给 3 秒。
      this.getUIContext().getPromptAction().showToast({ message: message, duration: 3000 });
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  private async loginWithHuawei(): Promise<void> {
    if (this.loggingIn) {
      return;
    }
    this.loggingIn = true;
    try {
      const context = getContext(this) as common.UIAbilityContext;
      await AuthService.get().loginWithHuawei(context);
    } catch (error) {
      let message = '登录没有完成，请稍后再试';
      if (error instanceof AppError) {
        message = error.code === 'LOGIN_CANCEL' ? Copy.loginCancelled() : error.message;
      }
      Logger.warn(TAG, 'huawei login failed');
      this.toast(message);
    } finally {
      this.loggingIn = false;
    }
  }

  private openDevDialog(): void {
    if (this.loggingIn) {
      return;
    }
    this.devNickname = '';
    this.showDevDialog = true;
  }

  private closeDevDialog(): void {
    if (this.devBusy) {
      return;
    }
    this.showDevDialog = false;
  }

  private async devLogin(): Promise<void> {
    if (this.devBusy) {
      return;
    }
    const nickname = this.devNickname.trim();
    if (nickname.length < 2 || nickname.length > 16) {
      this.toast('昵称需要 2 到 16 个字');
      return;
    }
    this.devBusy = true;
    try {
      await AuthService.get().devLogin(nickname);
      this.showDevDialog = false;
    } catch (error) {
      let message = '本地登录没有完成';
      if (error instanceof AppError) {
        message = error.message;
      }
      Logger.warn(TAG, 'dev login failed');
      this.toast(message);
    } finally {
      this.devBusy = false;
    }
  }

  @Builder
  devDialog() {
    Column({ space: Space.M }) {
      Text('本地账号登录')
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .width('100%')
      Text('调试用，不连接华为账号。')
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
        .width('100%')
      TextInput({ placeholder: '昵称', text: this.devNickname })
        .height(48)
        .fontSize(FontSize.BODY)
        .fontColor(ThemeService.tokens().text)
        .backgroundColor(ThemeService.tokens().canvas)
        .borderWidth(1)
        .borderColor(ThemeService.tokens().line)
        .borderRadius(12)
        .padding({ left: Space.M, right: Space.M })
        .onChange((value: string) => {
          this.devNickname = value;
        })
      PrimaryButton({
        label: this.devBusy ? '正在登录…' : '登录',
        isEnabled: !this.devBusy,
        fillColor: ThemeService.tokens().text,
        textColor: ThemeService.tokens().canvas,
        onTap: () => {
          this.devLogin();
        }
      })
      Text('取消')
        .fontSize(FontSize.SMALL)
        .fontColor(ThemeService.tokens().textSecondary)
        .width('100%')
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          this.closeDevDialog();
        })
    }
    .width('86%')
    .padding(Space.XL)
    .backgroundColor(ThemeService.tokens().surface)
    .borderRadius(20)
    .onClick(() => {
    })
    .transition(TransitionEffect.OPACITY.animation({ duration: 200 }))
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      Column() {
        Text('圈地运动')
          .fontSize(FontSize.DISPLAY)
          .fontWeight(FontWeight.Bold)
          .fontColor(ThemeService.tokens().text)
          .width('100%')
        Text('跑步、骑行、步行，各有一张领地地图。')
          .fontSize(FontSize.BODY)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
          .margin({ top: Space.S })
        if (AppConfig.ALLOW_DEV_LOGIN) {
          Text('本地账号登录')
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().textSecondary)
            .width('100%')
            .height(40)
            .textAlign(TextAlign.Center)
            .margin({ top: Space.L })
            .onClick(() => {
              this.openDevDialog();
            })
        }
        Blank()
        PrimaryButton({
          label: this.loggingIn ? '正在登录…' : '使用华为账号登录',
          isEnabled: !this.loggingIn,
          fillColor: ThemeService.tokens().text,
          textColor: ThemeService.tokens().canvas,
          onTap: () => {
            this.loginWithHuawei();
          }
        })
        Text('登录后，你圈出的领地才会记在你名下。')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
          .textAlign(TextAlign.Center)
          .margin({ top: Space.M })
      }
      .width('100%')
      .height('100%')
      .padding({ left: Space.PAGE, right: Space.PAGE, top: 120, bottom: Space.XL })
      .alignItems(HorizontalAlign.Start)
      .backgroundColor(ThemeService.tokens().canvas)

      if (this.showDevDialog) {
        Column()
          .width('100%')
          .height('100%')
          .backgroundColor('#66000000')
          .onClick(() => {
            this.closeDevDialog();
          })
          .transition(TransitionEffect.OPACITY.animation({ duration: 200 }))
      }
      if (this.showDevDialog) {
        this.devDialog()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
