import { AppText } from '../components/AppText';
import { AppIcon } from '../components/AppIcon';
import { BackButton } from '../components/BackButton';
import { promptAction } from '@kit.ArkUI';
import { AppVersion } from '../common/Version';
import { ThemeLibrary, ThemeTokens, Themes } from '../common/Theme';
import { Sport } from '../common/Types';
import { DrawCheck } from '../components/DrawCheck';
import { ElasticSwitch } from '../components/ElasticSwitch';
import { LiquidSlider } from '../components/LiquidSlider';
import { Nav } from '../services/Nav';
import { ThemeOption, ThemeService } from '../services/ThemeService';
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
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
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

  @State private flipAngle: number = 0;
  @State private flipped: boolean = false;
  private versionTaps: number = 0;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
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

  private selectTheme(id: string): void {
    ThemeService.setTheme(id);
    this.flipped = false;
    this.flipAngle = 0;
  }

  private toggleFlip(): void {
    if (ThemeService.reduceMotion()) {
      this.flipped = !this.flipped;
      this.flipAngle = this.flipped ? 180 : 0;
      return;
    }
    this.flipped = !this.flipped;
    animateTo({ duration: 520, curve: Curve.EaseInOut }, () => {
      this.flipAngle = this.flipped ? 180 : 0;
    });
  }

  private previewText(): string {
    if (this.themeId === Themes.SYSTEM) {
      return '纸纹 3% · 细线 1vp · 无模糊';
    }
    if (this.themeId === Themes.CLAY) {
      return '外投影 2 层 · 内高光 1vp · 圆角 24';
    }
    return '模糊 24 · 染色 64% · 饱和 1.2';
  }

  private previewFit(): string {
    if (this.themeId === Themes.SYSTEM) {
      return '适用：安静、省电、低端机；不适用：需要浮层玻璃的场景。';
    }
    if (this.themeId === Themes.CLAY) {
      return '适用：柔和、温暖；不适用：高密度数据表。';
    }
    return '适用：浮动层、导航、抽屉；不适用：正文、长列表。';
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
  themeCard(option: ThemeOption) {
    Row({ space: 12 }) {
      Stack({ alignContent: Alignment.Center }) {
        Rect()
          .width('100%')
          .height(44)
          .radius(10)
          .fill(ThemeLibrary.get(option.id, this.dark).canvas)
        Polyline({ width: 56, height: 30 })
          .points([[2, 24], [14, 8], [28, 18], [42, 5], [54, 14]])
          .stroke(ThemeLibrary.get(option.id, this.dark).run)
          .strokeWidth(2)
          .fill(ThemeTokens.rgba(ThemeLibrary.get(option.id, this.dark).run, 0.18))
        if (this.themeId === option.id) {
          Row() {
            DrawCheck({ checked: true, boxSize: 14, color: ThemeLibrary.get(option.id, this.dark).accent })
          }
          .position({ x: 68, y: 2 })
          .width(22)
          .height(22)
          .borderRadius(11)
          .backgroundColor(ThemeLibrary.get(option.id, this.dark).surfaceRaised)
        }
      }
      .width(96)
      .height(46)
      .clip(true)
      Column({ space: 2 }) {
        Row({ space: 8 }) {
          Text(option.name)
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.tokens().text)
            .maxLines(1)
          if (option.recommended) {
            Text('推荐')
              .fontSize(10)
              .fontColor(this.tokens().accentText)
              .padding({ left: 6, right: 6, top: 2, bottom: 2 })
              .borderRadius(8)
              .backgroundColor(this.tokens().surfaceSunken)
          }
        }
        Text(option.desc)
          .fontSize(11)
          .fontColor(this.tokens().textSecondary)
          .maxLines(2)
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .padding(10)
    .borderRadius(14)
    .borderWidth(this.themeId === option.id ? 2 : 1)
    .borderColor(this.themeId === option.id ? this.tokens().accent : this.tokens().line)
    .backgroundColor(this.tokens().surface)
    .onClick(() => {
      this.selectTheme(option.id);
    })
  }

  @Builder
  previewCard() {
    Stack({ alignContent: Alignment.Center }) {
      // 正面
      Column({ space: 6 }) {
        Row() {
          Text(this.tokens().name)
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.tokens().text)
          Blank()
          Text('轻点翻面')
            .fontSize(10)
            .fontColor(this.tokens().textSecondary)
            .maxLines(2)
        }
        .width('100%')
        Stack({ alignContent: Alignment.Center }) {
          Rect()
            .width('100%')
            .height(76)
            .radius(12)
            .fill(this.tokens().isGlass() ? this.tokens().glassRegular : this.tokens().surfaceSunken)
          Polyline({ width: 160, height: 52 })
            .points([[8, 44], [38, 16], [76, 34], [112, 10], [150, 30]])
            .stroke(this.tokens().run)
            .strokeWidth(3)
            .fill(ThemeTokens.rgba(this.tokens().run, 0.16))
          Row()
            .width(120)
            .height(26)
            .borderRadius(13)
            .backgroundColor(this.tokens().isGlass() ? this.tokens().glassThick : this.tokens().surfaceRaised)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .position({ x: 20, y: 58 })
        }
        .width('100%')
        .height(82)
        Text(this.previewText())
          .fontSize(11)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
          .maxLines(2)
      }
      .width('100%')
      .padding(12)
      .opacity(this.flipAngle < 90 ? 1 : 0)

      // 背面（预旋转，文字不镜像）
      Column({ space: 6 }) {
        Text('材质说明')
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().text)
          .width('100%')
        Text(this.previewText())
          .fontSize(12)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
        Text(this.previewFit())
          .fontSize(11)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
          .maxLines(2)
        Row() {
          Text(this.tokens().isGlass() ? 'C 档自动磨砂' : 'C 档仅降阴影与粒子')
            .fontSize(10)
            .fontColor(this.tokens().accentText)
          Blank()
          Text('翻回')
            .fontSize(10)
            .fontColor(this.tokens().textSecondary)
        }
        .width('100%')
      }
      .width('100%')
      .padding(12)
      .opacity(this.flipAngle >= 90 ? 1 : 0)
      .rotate({ y: 1, angle: 180 })
    }
    .width('100%')
    .constraintSize({ minHeight: 150 })
    .borderRadius(this.tokens().isClay() ? 24 : 20)
    .backgroundColor(this.tokens().isGlass() ? this.tokens().glassRegular : this.tokens().surface)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .shadow({
      radius: this.tokens().isGlass() || this.tokens().isClay() ? this.tokens().shadowRadius : 0,
      color: this.tokens().shadowColor,
      offsetX: 0,
      offsetY: this.tokens().shadowOffsetY
    })
    .rotate({ y: 1, angle: this.flipAngle, perspective: 1200 })
    .onClick(() => {
      this.toggleFlip();
    })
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
            .fontSize(12)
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
      this.sectionTitle('外观')
      Column({ space: 8 }) {
        ForEach(ThemeService.options, (option: ThemeOption) => {
          this.themeCard(option)
        }, (option: ThemeOption) => option.id)
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 4 })

      this.previewCard()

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
              .fontSize(15)
              .fontColor(this.tokens().text)
            Blank()
            Text(this.labelLimit.toString() + ' 个')
              .fontSize(12)
              .fontColor(this.tokens().textSecondary)
          }
          .width('100%')
          Text('越多越热闹，越少越清爽')
            .fontSize(11)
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
        this.linkRow('恢复默认外观', () => {
          ThemeService.reset();
          this.reduceTransparency = false;
          this.motionMode = 'system';
          this.labelLimit = 12;
          this.flipped = false;
          this.flipAngle = 0;
          this.toast('已恢复默认外观');
        })
      }
      .width('100%')
      .margin({ top: 4 })
      .borderRadius(16)
      .borderWidth(1)
      .borderColor(this.tokens().line)
      .backgroundColor(this.tokens().surface)
      .clip(true)

      Text('切换风格不会改变领地、记录与规则。')
        .fontSize(11)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
        .padding({ left: 16, top: 8, bottom: 2 })

      if (ThemeService.tier() === 'C' || this.reduceTransparency) {
        Text('已为当前设备优化透明度与模糊，信息与操作不变。')
          .fontSize(11)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
          .padding({ left: 16, top: 4 })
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
                  .fontSize(12)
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
              .fontSize(11)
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
