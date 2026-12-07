import { AppText } from '../components/AppText';
import { AppIcon } from '../components/AppIcon';
import { BackButton } from '../components/BackButton';
import { promptAction } from '@kit.ArkUI';
import { AppVersion } from '../common/Version';
import { FontSize, ThemeTokens } from '../common/Theme';
import { Sport } from '../common/Types';
import { DrawCheck } from '../components/DrawCheck';
import { ElasticSwitch } from '../components/ElasticSwitch';
import { LiquidSlider } from '../components/LiquidSlider';
import { Nav } from '../services/Nav';
import { ThemeService } from '../services/ThemeService';
import { LocalDb } from '../services/LocalDb';
import { Logger } from '../utils/Logger';

const TAG: string = 'SettingsPage';

/** 减少动效三态选项。 */
class MotionOption {
  id: string = 'system';
  label: string = '跟随系统';

  constructor(id: string, label: string) {
    this.id = id;
    this.label = label;
  }
}

/** 2.1 设置：外观（主题/透明度/动效/标签数量）+ 体验/通知/数据/关于。 */
@Component
export struct SettingsPage {
  @StorageLink('app.dark') dark: boolean = false;
  @StorageLink('appearance.reduceTransparency') reduceTransparency: boolean = false;
  @StorageLink('appearance.motion') motionMode: string = 'system';
  @StorageLink('settings.reduceMotion') reduceMotion: boolean = false;
  @StorageLink('settings.sound') soundOn: boolean = false;
  @StorageLink('settings.haptics') hapticsOn: boolean = true;
  @StorageLink('settings.mapLabels') mapLabels: boolean = true;
  @StorageLink('settings.notifyRetake') notifyRetake: boolean = true;
  @StorageLink('settings.notifySeason') notifySeason: boolean = true;
  @StorageLink('settings.notifyBounty') notifyBounty: boolean = true;
  @StorageLink('map.labelLimit') labelLimit: number = 12;

  private versionTaps: number = 0;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.dark = this.dark;
    return t;
  }

  private toast(message: string): void {
    try {
      const options: promptAction.ShowToastOptions = { message: message };
      this.getUIContext().getPromptAction().showToast(options);
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  private clearCache(): void {
    const run = async (): Promise<void> => {
      try {
        await LocalDb.get().clearTerritoryCache(Sport.Run);
        await LocalDb.get().clearTerritoryCache(Sport.Ride);
        await LocalDb.get().clearTerritoryCache(Sport.Walk);
        this.toast('地图缓存已清理');
      } catch (error) {
        Logger.warn(TAG, 'clear cache failed');
        this.toast('清理没有完成，请稍后再试');
      }
    };
    run();
  }

  private setMotion(mode: string): void {
    this.motionMode = mode;
    this.reduceMotion = mode === 'on';
  }

  private onVersionTap(): void {
    this.versionTaps += 1;
    if (this.versionTaps >= 5) {
      this.versionTaps = 0;
      Nav.push(Nav.CRAFT_BENCH);
      this.toast('质感校准台已打开');
    } else if (this.versionTaps >= 3) {
      this.toast('再点 ' + (5 - this.versionTaps).toString() + ' 次打开质感校准台');
    }
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      AppText({ text: '设置', role: 'h2', color: this.tokens().text })
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .constraintSize({ minHeight: 52 })
    .padding({ left: 8, right: 16, top: 4, bottom: 4 })
  }

  @Builder
  sectionTitle(title: string) {
    AppText({ text: title, role: 'caption', color: this.tokens().textSecondary })
      .width('100%')
      .padding({ left: 16, top: 18, bottom: 6 })
  }

  @Builder
  motionRow() {
    Column({ space: 8 }) {
      Row() {
        Column({ space: 2 }) {
          AppText({ text: '减少动效', role: 'body', color: this.tokens().text })
          AppText({ text: '减少位移、粒子与 3D，不影响信息', role: 'caption', color: this.tokens().textSecondary })
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
      }
      .width('100%')
      Row({ space: 6 }) {
        ForEach([
          new MotionOption('system', '跟随系统'),
          new MotionOption('on', '开启'),
          new MotionOption('off', '关闭')
        ], (item: MotionOption) => {
          Text(item.label)
            .fontSize(FontSize.CAPTION)
            .fontColor(this.motionMode === item.id ? this.tokens().onRun : this.tokens().text)
            .constraintSize({ minHeight: 30 })
            .padding({ left: 10, right: 10, top: 4, bottom: 4 })
            .borderRadius(15)
            .backgroundColor(this.motionMode === item.id ? this.tokens().text : this.tokens().surfaceSunken)
            .onClick(() => {
              this.setMotion(item.id);
            })
        }, (item: MotionOption) => item.id)
      }
      .width('100%')
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
    .backgroundColor(this.tokens().surface)
  }

  @Builder
  switchRow(title: string, desc: string, isOn: boolean, onChange: (value: boolean) => void) {
    Row({ space: 12 }) {
      Column({ space: 3 }) {
        AppText({ text: title, role: 'body', color: this.tokens().text })
          .width('100%')
        if (desc.length > 0) {
          AppText({ text: desc, role: 'caption', color: this.tokens().textSecondary })
            .width('100%')
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      ElasticSwitch({
        isOn: isOn,
        onChanged: (value: boolean) => {
          onChange(value);
        }
      })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
    .backgroundColor(this.tokens().surface)
  }

  @Builder
  linkRow(title: string, action: () => void) {
    Row() {
      AppText({ text: title, role: 'body', color: this.tokens().text })
      Blank()
      AppIcon({ name: 'chevronRight', iconSize: 18, color: ThemeService.tokens().textSecondary })
    }
    .width('100%')
    .constraintSize({ minHeight: 52 })
    .padding({ left: 16, right: 16, top: 8, bottom: 8 })
    .backgroundColor(this.tokens().surface)
    .onClick(() => {
      action();
    })
  }

  @Builder
  appearanceSection() {
    Column() {
      this.sectionTitle('显示')

      Column() {
        this.switchRow('降低透明度', '关闭背景模糊，文字更清晰', this.reduceTransparency,
          (value: boolean) => {
            this.reduceTransparency = value;
          })
        Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
        this.motionRow()
        Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
        Column({ space: 2 }) {
          Row() {
            Text('地图标签数量')
              .fontSize(FontSize.SMALL)
              .fontColor(this.tokens().text)
            Blank()
            Text(this.labelLimit.toString() + ' 个')
              .fontSize(FontSize.CAPTION)
              .fontColor(this.tokens().textSecondary)
          }
          .width('100%')
          Text('越多越热闹，越少越清爽')
            .fontSize(FontSize.MICRO)
            .fontColor(this.tokens().textSecondary)
            .width('100%')
        }
        .width('100%')
        .padding({ left: 16, right: 16, top: 12, bottom: 2 })
        .opacity(this.mapLabels ? 1 : 0.4)
        LiquidSlider({
          value: this.labelLimit,
          min: 6,
          max: 20,
          onChanged: (value: number) => {
            if (this.mapLabels) {
              this.labelLimit = value;
            }
          }
        })
        .padding({ left: 12, right: 12 })
        .enabled(this.mapLabels)
        this.linkRow('恢复默认显示', () => {
          AppStorage.setOrCreate<boolean>('appearance.reduceTransparency', false);
          this.reduceTransparency = false;
          this.motionMode = 'system';
          this.labelLimit = 12;
          this.toast('已恢复默认显示');
        })
      }
      .width('100%')
      .margin({ top: 4 })
      .borderRadius(16)
      .borderWidth(1)
      .borderColor(this.tokens().line)
      .backgroundColor(this.tokens().surface)
      .clip(true)

      if (ThemeService.tier() === 'C' || this.reduceTransparency) {
        Text('已为当前设备优化透明度与模糊，信息与操作不变。')
          .fontSize(FontSize.MICRO)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
          .padding({ left: 16, top: 8 })
      }
    }
    .width('100%')
  }

  build() {

    NavDestination() {
      Column() {
        this.titleBar()
        Scroll() {
          Column() {
            this.appearanceSection()

            this.sectionTitle('体验')
            Column() {
              this.switchRow('触感', '收口、自动暂停、落印时短振动', this.hapticsOn,
                (value: boolean) => {
                  this.hapticsOn = value;
                })
              Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
              this.switchRow('地图标签', '显示自己和他人领地的名称', this.mapLabels,
                (value: boolean) => {
                  this.mapLabels = value;
                })
              Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
              this.switchRow('声音', '当前版本暂无音效资源，保留开关', this.soundOn,
                (value: boolean) => {
                  this.soundOn = value;
                })
            }
            .width('100%')
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .backgroundColor(this.tokens().surface)
            .clip(true)

            this.sectionTitle('通知')
            Column() {
              Row({ space: 12 }) {
                Column({ space: 3 }) {
                  AppText({ text: '失地通知', role: 'body', color: this.tokens().text })
                  AppText({ text: '应用内不可关闭；系统推送可单独关闭', role: 'caption', color: this.tokens().textSecondary })
                }
                .alignItems(HorizontalAlign.Start)
                .layoutWeight(1)
                Text('始终开启')
                  .fontSize(FontSize.CAPTION)
                  .fontColor(this.tokens().textSecondary)
              }
              .width('100%')
              .padding({ left: 16, right: 16, top: 12, bottom: 12 })
              Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
              this.switchRow('夺回通知', '夺回成功时通知', this.notifyRetake,
                (value: boolean) => {
                  this.notifyRetake = value;
                })
              Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
              this.switchRow('赛季通知', '赛季里程碑与结束', this.notifySeason,
                (value: boolean) => {
                  this.notifySeason = value;
                })
              Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
              this.switchRow('悬赏通知', '悬赏完成时通知', this.notifyBounty,
                (value: boolean) => {
                  this.notifyBounty = value;
                })
            }
            .width('100%')
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .backgroundColor(this.tokens().surface)
            .clip(true)

            this.sectionTitle('数据')
            Column() {
              this.linkRow('清理地图缓存', () => {
                this.clearCache();
              })
              Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
              this.linkRow('问题与建议 / 申诉', () => {
                Nav.push(Nav.FEEDBACK);
              })
            }
            .width('100%')
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .backgroundColor(this.tokens().surface)
            .clip(true)

            this.sectionTitle('关于')
            Column() {
              this.linkRow('版本 ' + AppVersion.NAME + ' (' + AppVersion.CODE + ')', () => {
                this.onVersionTap();
              })
              Divider().color(this.tokens().line).strokeWidth(1).margin({ left: 16, right: 16 })
              this.linkRow('隐私政策 / 用户协议', () => {
                Nav.push(Nav.PRIVACY);
              })
            }
            .width('100%')
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .backgroundColor(this.tokens().surface)
            .clip(true)

            Text('隐私说明与账号注销在「我的」页。')
              .fontSize(FontSize.MICRO)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
              .padding({ left: 16, top: 18, bottom: 32 })
          }
          .width('100%')
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(this.tokens().canvas)
  }
}
