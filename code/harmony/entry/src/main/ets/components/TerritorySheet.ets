import { AppStore } from '../services/AppStore';
import { Format } from '../common/Format';
import { Metrics as Metric, Space, ThemeTokens } from '../common/Theme';
import { Territory, TerritoryLineageEvent } from '../common/Types';
import { EmblemItem } from '../services/ApiModels';
import { AppError } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';

/**
 * 领地名片：名字、主人、面积、编年史与命名入口。
 * 只画面板本身：遮罩与进出动画由 MapPage 负责。
 */
@Component
export struct TerritorySheet {
  @Prop territory: Territory = new Territory();
  onClose: () => void = () => {
  };
  onAbandon: (id: string) => void = (id: string) => {
  };
  onChronicle: (id: string) => void = (id: string) => {
  };
  onBattleReport: (id: string) => void = (id: string) => {
  };
  emblems: EmblemItem[] = [];
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  onEmblem: (id: string, emblem: string) => Promise<Territory> =
    async (id: string, emblem: string): Promise<Territory> => new Territory();
  onRename: (id: string, name: string) => Promise<Territory> =
    async (id: string, name: string): Promise<Territory> => new Territory();

  @State editing: boolean = false;
  @State draft: string = '';
  @State saving: boolean = false;
  @State error: string = '';
  @State emblemEditing: boolean = false;
  @State emblemError: string = '';

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private isMine(): boolean {
    const user = AppStore.get().user;
    return user !== null && user.id === this.territory.owner.id;
  }

  private nameLabel(): string {
    return this.territory.name.length > 0 ? this.territory.name : '未命名领地';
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

  private emblemSymbol(): string {
    if (this.territory.emblem.length === 0) {
      return '';
    }
    for (const emblem of this.emblems) {
      if (emblem.id === this.territory.emblem) {
        return emblem.name;
      }
    }
    return '';
  }

  private async selectEmblem(emblem: EmblemItem): Promise<void> {
    if (!emblem.unlocked) {
      this.emblemError = '还差 ' + emblem.threshold.toString() + ' 枚印章解锁';
      return;
    }
    this.emblemError = '';
    try {
      await this.onEmblem(this.territory.id, emblem.id);
      this.emblemEditing = false;
    } catch (error) {
      this.emblemError = error instanceof AppError ? error.message : '换徽记没有完成';
    }
  }

  private startEdit(): void {
    this.draft = this.territory.name;
    this.error = '';
    this.editing = true;
  }

  private async saveName(): Promise<void> {
    const name = this.draft.trim();
    if (name.length < 2 || name.length > 8) {
      this.error = '领地名需要 2–8 个字符';
      return;
    }
    this.saving = true;
    this.error = '';
    try {
      await this.onRename(this.territory.id, name);
      this.editing = false;
    } catch (error) {
      this.error = error instanceof AppError ? error.message : '改名失败，请稍后再试';
    } finally {
      this.saving = false;
    }
  }

  private eventLabel(event: TerritoryLineageEvent): string {
    if (event.type === 'created') {
      return '第一次落印，成为一块领地';
    }
    if (event.type === 'transferred') {
      return '整块划转，换了主人';
    }
    if (event.type === 'absorbed') {
      return '并入了一块更早的领地';
    }
    if (event.type === 'renamed') {
      const from = event.from.length > 0 ? event.from : '未命名';
      return '改名：' + from + ' → ' + event.to;
    }
    if (event.type === 'emblem_changed') {
      return '换了一枚徽记';
    }
    return '领地发生变化';
  }

  @Builder
  chronicle() {
    Column({ space: 8 }) {
      Text('编年史')
        .fontSize(12)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
      if (this.territory.lineageEvents.length === 0) {
        Text('还没有故事。下一次落印、改名或划转，会被记在这里。')
          .fontSize(12)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
          .lineHeight(18)
      } else {
        ForEach(this.territory.lineageEvents.slice(-4).reverse(),
          (event: TerritoryLineageEvent) => {
            Row({ space: 8 }) {
              Column()
                .width(6)
                .height(6)
                .borderRadius(3)
                .backgroundColor(ThemeService.tokens().accent)
                .margin({ top: 6 })
              Column({ space: 2 }) {
                Text(this.eventLabel(event))
                  .fontSize(12)
                  .fontColor(this.tokens().text)
                  .width('100%')
                Text(Format.chineseDate(event.at))
                  .fontSize(10)
                  .fontColor(this.tokens().textSecondary)
                  .width('100%')
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
            }
            .width('100%')
            .alignItems(VerticalAlign.Top)
          }, (event: TerritoryLineageEvent) => event.at + event.type)
      }
    }
    .alignItems(HorizontalAlign.Start)
    .width('100%')
    .padding({ top: 4 })
  }

  build() {
    Column({ space: Space.S }) {
      Row() {
        Row()
          .width(36)
          .height(4)
          .borderRadius(2)
          .backgroundColor(this.tokens().line)
      }
      .width('100%')
      .justifyContent(FlexAlign.Center)
      .margin({ top: Space.S })

      Row() {
        Text(Format.sportName(this.territory.sport))
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().onLayer(this.territory.sport))
          .backgroundColor(this.tokens().layer(this.territory.sport))
          .padding({ left: 8, right: 8, top: 2, bottom: 2 })
          .borderRadius(8)
        Blank()
        Text('关闭')
          .fontSize(13)
          .fontColor(this.tokens().textSecondary)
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

      Row({ space: 6 }) {
        if (this.emblemSymbol().length > 0) {
          Text(this.emblemSymbol())
            .fontSize(18)
            .fontWeight(FontWeight.Medium)
            .fontColor(ThemeService.tokens().accent)
            .width(32)
            .height(32)
            .textAlign(TextAlign.Center)
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(ThemeService.tokens().accent)
        }
        Text(this.nameLabel())
          .fontSize(26)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.tokens().text)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .layoutWeight(1)
        if (this.isMine() && !this.editing) {
          Text(this.territory.name.length > 0 ? '改名' : '命名')
            .fontSize(12)
            .fontColor(this.tokens().text)
            .height(32)
            .padding({ left: 10, right: 10 })
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .onClick(() => {
              this.startEdit();
            })
          Text('徽记')
            .fontSize(12)
            .fontColor(this.tokens().text)
            .height(32)
            .padding({ left: 10, right: 10 })
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .onClick(() => {
              this.emblemEditing = !this.emblemEditing;
              this.emblemError = '';
            })
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      if (this.editing) {
        Column({ space: 6 }) {
          TextInput({ text: this.draft, placeholder: '给这块地起个名字（2–8 字）' })
            .fontSize(15)
            .height(44)
            .maxLength(8)
            .onChange((value: string) => {
              this.draft = value;
            })
          Row({ space: 8 }) {
            Text('取消')
              .fontSize(13)
              .fontColor(this.tokens().textSecondary)
              .height(36)
              .padding({ left: 10, right: 10 })
              .onClick(() => {
                this.editing = false;
                this.error = '';
              })
            Blank()
            Text(this.saving ? '保存中' : '保存名字')
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor(ThemeService.tokens().canvas)
              .height(36)
              .padding({ left: 14, right: 14 })
              .borderRadius(18)
              .backgroundColor(ThemeService.tokens().text)
              .onClick(() => {
                this.saveName();
              })
          }
          .width('100%')
          if (this.error.length > 0) {
            Text(this.error)
              .fontSize(12)
              .fontColor(this.tokens().danger)
              .width('100%')
          }
        }
        .width('100%')
        .padding(10)
        .borderRadius(12)
        .backgroundColor(this.tokens().surface)
      }

      if (this.emblemEditing) {
        Column({ space: 6 }) {
          Grid() {
            ForEach(this.emblems, (emblem: EmblemItem) => {
              GridItem() {
                Column({ space: 2 }) {
                  Text(emblem.name)
                    .fontSize(16)
                    .fontWeight(FontWeight.Medium)
                    .fontColor(emblem.unlocked ? ThemeService.tokens().accent : this.tokens().textSecondary)
                    .width(34)
                    .height(34)
                    .textAlign(TextAlign.Center)
                    .borderRadius(17)
                    .borderWidth(1)
                    .borderColor(emblem.unlocked ? ThemeService.tokens().accent : this.tokens().line)
                    .opacity(emblem.unlocked ? 1 : 0.45)
                  Text(emblem.unlocked ? '可用' : emblem.threshold.toString() + ' 印')
                    .fontSize(8)
                    .fontColor(this.tokens().textSecondary)
                }
                .width('100%')
                .onClick(() => {
                  this.selectEmblem(emblem);
                })
              }
            }, (emblem: EmblemItem) => emblem.id)
          }
          .columnsTemplate('1fr 1fr 1fr 1fr 1fr 1fr')
          .rowsGap(6)
          .columnsGap(4)
          .width('100%')
          .height(96)
          .scrollBar(BarState.Off)
          if (this.emblemError.length > 0) {
            Text(this.emblemError)
              .fontSize(11)
              .fontColor(this.tokens().danger)
              .width('100%')
          }
        }
        .width('100%')
        .padding(10)
        .borderRadius(12)
        .backgroundColor(this.tokens().surface)
      }

      Text(this.ownerLabel())
        .fontSize(14)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
        .margin({ top: 2 })

      Text(Format.area(this.territory.areaM2))
        .fontSize(32)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.tokens().text)
        .width('100%')

      if (this.acquiredLabel().length > 0) {
        Text(this.acquiredLabel())
          .fontSize(13)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
      }

      Divider()
        .color(this.tokens().line)
        .margin({ top: 6, bottom: 6 })

      this.chronicle()

      Row() {
        Text('查看完整编年史  ›')
          .fontSize(13)
          .fontColor(this.tokens().text)
          .layoutWeight(1)
          .height(36)
          .onClick(() => {
            this.onChronicle(this.territory.id);
          })
        Text('生成战报  ›')
          .fontSize(13)
          .fontColor(this.tokens().text)
          .height(36)
          .onClick(() => {
            this.onBattleReport(this.territory.id);
          })
      }
      .width('100%')

      if (this.isMine()) {
        Text('放弃这块领地')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().danger)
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
    .backgroundColor(this.tokens().overlay)
    .borderRadius({ topLeft: Metric.SHEET_RADIUS, topRight: Metric.SHEET_RADIUS })
    .onClick(() => {
    })
  }
}
