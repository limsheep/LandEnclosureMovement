import { AppStore } from '../services/AppStore';
import { Format } from '../common/Format';
import { Palette, Metrics as Metric, Space } from '../common/Theme';
import { Territory } from '../common/Types';

/**
 * 领地详情底部弹层的内容（UX 5.6）。
 * 只画面板本身：遮罩与进出动效由 MapPage 负责。
 */
@Component
export struct TerritorySheet {
  @Prop territory: Territory = new Territory();
  onClose: () => void = () => {
  };
  onAbandon: (id: string) => void = (id: string) => {
  };

  private isMine(): boolean {
    const user = AppStore.get().user;
    return user !== null && user.id === this.territory.owner.id;
  }

  private ownerLabel(): string {
    if (this.isMine()) {
      return '我的领地';
    }
    return this.territory.owner.nickname + ' · ' + this.territory.owner.shortCode;
  }

  private acquiredLabel(): string {
    const date = Format.chineseDate(this.territory.acquiredAt);
    if (date.length === 0) {
      return '';
    }
    return '自 ' + date + ' 起属于当前主人';
  }

  build() {
    Column({ space: Space.S }) {
      Row() {
        Row()
          .width(36)
          .height(4)
          .borderRadius(2)
          .backgroundColor($r('app.color.line'))
      }
      .width('100%')
      .justifyContent(FlexAlign.Center)
      .margin({ top: Space.S })

      Row() {
        Text(Format.sportName(this.territory.sport))
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(Palette.onLayer(this.territory.sport))
          .backgroundColor(Palette.layer(this.territory.sport))
          .padding({ left: 8, right: 8, top: 2, bottom: 2 })
          .borderRadius(8)
        Blank()
        Text('关闭')
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))
          .width(Metric.TOUCH_MIN)
          .height(Metric.TOUCH_MIN)
          .textAlign(TextAlign.Center)
          .accessibilityText('关闭')
          .onClick(() => {
            this.onClose();
          })
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Text(this.ownerLabel())
        .fontSize(16)
        .fontColor($r('app.color.ink'))
        .width('100%')
        .margin({ top: Space.XS })

      Text(Format.area(this.territory.areaM2))
        .fontSize(32)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
        .width('100%')

      if (this.acquiredLabel().length > 0) {
        Text(this.acquiredLabel())
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))
          .width('100%')
      }

      if (this.isMine()) {
        Text('放弃这块领地')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.danger'))
          .width('100%')
          .height(48)
          .textAlign(TextAlign.Center)
          .margin({ top: Space.S })
          .accessibilityText('放弃这块领地')
          .onClick(() => {
            this.onAbandon(this.territory.id);
          })
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding({ left: Space.XL, right: Space.XL, top: 0, bottom: Space.XL })
    .backgroundColor($r('app.color.sheet'))
    .borderRadius({ topLeft: Metric.SHEET_RADIUS, topRight: Metric.SHEET_RADIUS })
    .onClick(() => {
    })
  }
}
