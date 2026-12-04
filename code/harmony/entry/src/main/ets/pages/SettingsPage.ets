import { promptAction } from '@kit.ArkUI';
import { Palette, Space } from '../common/Theme';
import { Nav } from '../services/Nav';
import { LocalDb } from '../services/LocalDb';
import { Sport } from '../common/Types';
import { Logger } from '../utils/Logger';

const TAG: string = 'SettingsPage';

/** FR-19 设置：触感/减少动效/地图标签/通知分项/缓存。 */
@Component
export struct SettingsPage {
  @StorageLink('settings.sound') soundOn: boolean = false;
  @StorageLink('settings.haptics') hapticsOn: boolean = true;
  @StorageLink('settings.reduceMotion') reduceMotion: boolean = false;
  @StorageLink('settings.mapLabels') mapLabels: boolean = true;
  @StorageLink('settings.notifyRetake') notifyRetake: boolean = true;
  @StorageLink('settings.notifySeason') notifySeason: boolean = true;
  @StorageLink('settings.notifyBounty') notifyBounty: boolean = true;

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
      Text('设置')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  sectionTitle(title: string) {
    Text(title)
      .fontSize(12)
      .fontColor($r('app.color.ink_secondary'))
      .width('100%')
      .padding({ left: 16, top: 18, bottom: 6 })
  }

  @Builder
  switchRow(title: string, desc: string, isOn: boolean, onChange: (value: boolean) => void) {
    Row({ space: 12 }) {
      Column({ space: 3 }) {
        Text(title)
          .fontSize(15)
          .fontColor($r('app.color.ink'))
          .width('100%')
        if (desc.length > 0) {
          Text(desc)
            .fontSize(11)
            .fontColor($r('app.color.ink_secondary'))
            .width('100%')
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Toggle({ type: ToggleType.Switch, isOn: isOn })
        .selectedColor(Palette.INK)
        .onChange((value: boolean) => {
          onChange(value);
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
    .backgroundColor($r('app.color.paper'))
  }

  @Builder
  linkRow(title: string, action: () => void) {
    Row() {
      Text(title)
        .fontSize(15)
        .fontColor($r('app.color.ink'))
      Blank()
      Text('›')
        .fontSize(18)
        .fontColor($r('app.color.ink_secondary'))
    }
    .width('100%')
    .height(52)
    .padding({ left: 16, right: 16 })
    .backgroundColor($r('app.color.paper'))
    .onClick(() => {
      action();
    })
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()
        Scroll() {
          Column() {
            this.sectionTitle('体验')
            this.switchRow('触感', '收口、自动暂停、落印时短振动', this.hapticsOn,
              (value: boolean) => {
                this.hapticsOn = value;
              })
            this.switchRow('减少动效', '关闭落印等仪式动画', this.reduceMotion,
              (value: boolean) => {
                this.reduceMotion = value;
              })
            this.switchRow('地图标签', '显示自己和他人领地的名称', this.mapLabels,
              (value: boolean) => {
                this.mapLabels = value;
              })
            this.switchRow('声音', '当前版本暂无音效资源，保留开关', this.soundOn,
              (value: boolean) => {
                this.soundOn = value;
              })

            this.sectionTitle('通知')
            Row({ space: 12 }) {
              Column({ space: 3 }) {
                Text('失地通知')
                  .fontSize(15)
                  .fontColor($r('app.color.ink'))
                Text('应用内不可关闭；系统推送可单独关闭')
                  .fontSize(11)
                  .fontColor($r('app.color.ink_secondary'))
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
              Text('始终开启')
                .fontSize(12)
                .fontColor($r('app.color.ink_secondary'))
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 12, bottom: 12 })
            .backgroundColor($r('app.color.paper'))

            this.switchRow('夺回通知', '夺回成功时通知', this.notifyRetake,
              (value: boolean) => {
                this.notifyRetake = value;
              })
            this.switchRow('赛季通知', '赛季里程碑与结束', this.notifySeason,
              (value: boolean) => {
                this.notifySeason = value;
              })
            this.switchRow('悬赏通知', '悬赏完成时通知', this.notifyBounty,
              (value: boolean) => {
                this.notifyBounty = value;
              })

            this.sectionTitle('数据')
            this.linkRow('清理地图缓存', () => {
              this.clearCache();
            })
            this.linkRow('问题与建议 / 申诉', () => {
              Nav.push(Nav.FEEDBACK);
            })

            Text('隐私说明与账号注销在「我的」页。')
              .fontSize(11)
              .fontColor($r('app.color.ink_secondary'))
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
      .backgroundColor($r('app.color.paper'))
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
  }
}
