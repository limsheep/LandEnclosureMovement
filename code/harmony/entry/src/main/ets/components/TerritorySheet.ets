import { AppStore } from '../services/AppStore';
import { Format } from '../common/Format';
import { FontSize, Metrics as Metric, Space, ThemeTokens } from '../common/Theme';
import { Territory, TerritoryLineageEvent } from '../common/Types';
import { EmblemItem } from '../services/ApiModels';
import { AppError } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';
import { AppText } from './AppText';
import { AppIcon } from './AppIcon';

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
    const owner = this.territory.owner;
    return user !== null && owner !== null && owner !== undefined && user.id === owner.id;
  }

  private nameLabel(): string {
    return (this.territory.name ?? '').length > 0 ? this.territory.name : '未命名领地';
  }

  private ownerLabel(): string {
    if (this.isMine()) {
      return '我的领地';
    }
    const owner = this.territory.owner;
    if (owner === null || owner === undefined) {
      return '已注销的跑者';
    }
    return (owner.nickname ?? '跑者') + ' · ' + (owner.shortCode ?? '');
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

  /** 编年史里的「谁」：划转前后主人 / 创建者 / 改名者。 */
  private eventActor(event: TerritoryLineageEvent): string {
    // 旧接口/旧缓存可能不带昵称字段，统一按空串兜底，避免读 length 闪退。
    const nickname = event.nickname ?? '';
    if (event.type === 'transferred') {
      const from = (event.fromNickname ?? '').length > 0 ? (event.fromNickname ?? '') : '前主人';
      const to = (event.toNickname ?? '').length > 0 ? (event.toNickname ?? '') : '新主人';
      return from + ' → ' + to;
    }
    if (event.type === 'absorbed') {
      return nickname.length > 0 ? '原主人 ' + nickname : '';
    }
    if (nickname.length === 0) {
      return '';
    }
    return event.type === 'created' ? '由 ' + nickname + ' 落印' : '由 ' + nickname;
  }

  @Builder
  chronicle() {
    Column({ space: Space.S }) {
      Row() {
        AppText({ text: '编年史', role: 'caption', color: this.tokens().textSecondary })
        Blank()
        if (this.territory.lineageEvents.length > 0) {
          AppText({
            text: this.territory.lineageEvents.length.toString() + ' 条',
            role: 'micro',
            color: this.tokens().textTertiary
          })
        }
      }
      .width('100%')
      if (this.territory.lineageEvents.length === 0) {
        AppText({
          text: '还没有故事。下一次落印、改名或划转，会被记在这里。',
          role: 'bodySmall',
          color: this.tokens().textSecondary
        })
      } else {
        ForEach(this.territory.lineageEvents.slice(-3).reverse(),
          (event: TerritoryLineageEvent) => {
            Row({ space: Space.M }) {
              Column()
                .width(6)
                .height(6)
                .borderRadius(3)
                .backgroundColor(this.tokens().accent)
                .margin({ top: 8 })
              Column({ space: 1 }) {
                AppText({ text: this.eventLabel(event), role: 'bodySmall', color: this.tokens().text })
                AppText({
                  text: this.eventActor(event).length > 0 ?
                    Format.chineseDate(event.at) + ' · ' + this.eventActor(event) :
                    Format.chineseDate(event.at),
                  role: 'micro',
                  color: this.tokens().textTertiary
                })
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
  }

  build() {
    Column({ space: Space.M }) {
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
        AppText({
          text: Format.sportName(this.territory.sport),
          role: 'caption',
          color: this.tokens().onLayer(this.territory.sport)
        })
          .padding({ left: 10, right: 10, top: 4, bottom: 4 })
          .borderRadius(10)
          .backgroundColor(this.tokens().layer(this.territory.sport))
        Blank()
        Stack() {
          AppIcon({ name: 'close', iconSize: 22, color: this.tokens().textSecondary })
        }
        .width(Metric.TOUCH_MIN)
        .height(Metric.TOUCH_MIN)
        .accessibilityText('关闭领地名片')
        .onClick(() => {
          this.onClose();
        })
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      Row({ space: Space.S }) {
        if (this.emblemSymbol().length > 0) {
          Text(this.emblemSymbol())
            .fontSize(FontSize.BODY)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.tokens().accent)
            .width(40)
            .height(40)
            .textAlign(TextAlign.Center)
            .borderRadius(20)
            .borderWidth(1)
            .borderColor(this.tokens().accent)
        }
        AppText({
          text: this.nameLabel(),
          role: 'h1',
          color: this.tokens().text,
          maxLinesValue: 2,
          ellipsisValue: true
        })
          .layoutWeight(1)
        if (this.isMine() && !this.editing) {
          AppText({
            text: this.territory.name.length > 0 ? '改名' : '命名',
            role: 'caption',
            color: this.tokens().text
          })
            .padding({ left: 12, right: 12, top: 8, bottom: 8 })
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .accessibilityText(this.territory.name.length > 0 ? '给领地改名' : '给领地命名')
            .onClick(() => {
              this.startEdit();
            })
          AppText({ text: '徽记', role: 'caption', color: this.tokens().text })
            .padding({ left: 12, right: 12, top: 8, bottom: 8 })
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .accessibilityText('更换领地徽记')
            .onClick(() => {
              this.emblemEditing = !this.emblemEditing;
              this.emblemError = '';
            })
        }
      }
      .width('100%')
      .alignItems(VerticalAlign.Center)

      AppText({ text: this.ownerLabel(), role: 'bodySmall', color: this.tokens().textSecondary })

      Column({ space: 2 }) {
        AppText({
          text: Format.area(this.territory.areaM2),
          role: 'h1',
          color: this.tokens().text,
          tabular: true
        })
        AppText({ text: '领地面积', role: 'caption', color: this.tokens().textSecondary })
        if (this.acquiredLabel().length > 0) {
          AppText({ text: this.acquiredLabel(), role: 'micro', color: this.tokens().textTertiary })
            .margin({ top: 4 })
        }
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .padding(Space.L)
      .borderRadius(20)
      .backgroundColor(this.tokens().surfaceSunken)

      if (this.editing) {
        Column({ space: Space.S }) {
          TextInput({ text: this.draft, placeholder: '给这块地起个名字（2–8 字）' })
            .fontSize(FontSize.SMALL)
            .constraintSize({ minHeight: 44 })
            .maxLength(8)
            .onChange((value: string) => {
              this.draft = value;
            })
          Row({ space: Space.S }) {
            AppText({ text: '取消', role: 'caption', color: this.tokens().textSecondary })
              .padding({ left: 10, right: 10, top: 10, bottom: 10 })
              .accessibilityText('取消改名')
              .onClick(() => {
                this.editing = false;
                this.error = '';
              })
            Blank()
            AppText({
              text: this.saving ? '保存中' : '保存名字',
              role: 'caption',
              color: this.tokens().canvas
            })
              .padding({ left: 14, right: 14, top: 10, bottom: 10 })
              .borderRadius(18)
              .backgroundColor(this.tokens().text)
              .accessibilityText(this.saving ? '正在保存名字' : '保存领地名字')
              .onClick(() => {
                this.saveName();
              })
          }
          .width('100%')
          if (this.error.length > 0) {
            AppText({ text: this.error, role: 'caption', color: this.tokens().danger })
          }
        }
        .width('100%')
        .padding(Space.M)
        .borderRadius(16)
        .backgroundColor(this.tokens().surfaceSunken)
      }

      if (this.emblemEditing) {
        Column({ space: Space.S }) {
          Grid() {
            ForEach(this.emblems, (emblem: EmblemItem) => {
              GridItem() {
                Column({ space: 2 }) {
                  Text(emblem.name)
                    .fontSize(FontSize.BODY)
                    .fontWeight(FontWeight.Medium)
                    .fontColor(emblem.unlocked ? this.tokens().accent : this.tokens().textSecondary)
                    .width(34)
                    .height(34)
                    .textAlign(TextAlign.Center)
                    .borderRadius(17)
                    .borderWidth(1)
                    .borderColor(emblem.unlocked ? this.tokens().accent : this.tokens().line)
                    .opacity(emblem.unlocked ? 1 : 0.45)
                  AppText({
                    text: emblem.unlocked ? '可用' : emblem.threshold.toString() + ' 印',
                    role: 'micro',
                    color: this.tokens().textSecondary
                  })
                }
                .width('100%')
                .accessibilityText(emblem.unlocked ? '徽记 ' + emblem.name + ' 可用' :
                  '徽记 ' + emblem.name + ' 未解锁')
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
          .constraintSize({ minHeight: 96 })
          .scrollBar(BarState.Off)
          if (this.emblemError.length > 0) {
            AppText({ text: this.emblemError, role: 'caption', color: this.tokens().danger })
          }
        }
        .width('100%')
        .padding(Space.M)
        .borderRadius(16)
        .backgroundColor(this.tokens().surfaceSunken)
      }

      Divider()
        .color(this.tokens().line)
        .margin({ top: Space.XS, bottom: Space.XS })

      this.chronicle()

      Column() {
        Row() {
          AppText({ text: '查看完整编年史', role: 'body', color: this.tokens().text })
            .layoutWeight(1)
          AppIcon({ name: 'chevronRight', iconSize: 20, color: this.tokens().textTertiary })
        }
        .width('100%')
        .constraintSize({ minHeight: 48 })
        .accessibilityText('查看完整编年史')
        .onClick(() => {
          this.onChronicle(this.territory.id);
        })
        Divider().color(this.tokens().line)
        Row() {
          AppText({ text: '生成战报', role: 'body', color: this.tokens().text })
            .layoutWeight(1)
          AppIcon({ name: 'chevronRight', iconSize: 20, color: this.tokens().textTertiary })
        }
        .width('100%')
        .constraintSize({ minHeight: 48 })
        .accessibilityText('生成领地战报')
        .onClick(() => {
          this.onBattleReport(this.territory.id);
        })
      }
      .width('100%')

      if (this.isMine()) {
        Row() {
          Blank()
          AppText({ text: '放弃这块领地', role: 'body', color: this.tokens().danger })
          Blank()
        }
        .width('100%')
        .constraintSize({ minHeight: 48 })
        .accessibilityText('放弃这块领地')
        .onClick(() => {
          this.onAbandon(this.territory.id);
        })
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding({ left: Space.XL, right: Space.XL, top: 0, bottom: Space.XL })
    .backgroundColor(this.tokens().surface)
    .borderRadius({ topLeft: Metric.SHEET_RADIUS, topRight: Metric.SHEET_RADIUS })
    .onClick(() => {
    })
  }
}
