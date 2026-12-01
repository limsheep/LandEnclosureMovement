import { promptAction } from '@kit.ArkUI';
import { Format } from '../common/Format';
import { Palette } from '../common/Theme';
import { LayerSet, layerOf, emptyLayerSet, Sport, User } from '../common/Types';
import { AppStore } from '../services/AppStore';
import { AuthService } from '../services/AuthService';
import { Nav } from '../services/Nav';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';

const TAG: string = 'MinePage';
const PANEL_RADIUS: number = 20;

/**
 * 我的（UX 5.9 / FR-7）。HomePage 的第三段 Tab 内容，不使用 NavDestination。
 * 三层卡片可点，进对应运动层的排行榜；昵称一行进编辑面板。
 */
@Component
export struct MinePage {
  @Prop @Watch('onVisibleChanged') visible: boolean = true;
  @State user: User | null = null;
  @State layers: LayerSet = emptyLayerSet();
  @State unread: number = 0;
  @State editing: boolean = false;
  @State draft: string = '';
  @State saving: boolean = false;

  aboutToAppear(): void {
    EventBus.on(Events.ME, this.onDataChanged);
    EventBus.on(Events.LAYERS, this.onDataChanged);
    EventBus.on(Events.NOTIFICATIONS, this.onDataChanged);
    this.snapshot();
    this.refresh();
  }

  aboutToDisappear(): void {
    EventBus.off(Events.ME, this.onDataChanged);
    EventBus.off(Events.LAYERS, this.onDataChanged);
    EventBus.off(Events.NOTIFICATIONS, this.onDataChanged);
  }

  onVisibleChanged(): void {
    if (this.visible) {
      this.snapshot();
      this.refresh();
    }
  }

  private onDataChanged = (payload: string): void => {
    this.snapshot();
  };

  private snapshot(): void {
    const store = AppStore.get();
    this.user = store.user;
    this.layers = store.layers;
    this.unread = store.unreadNotifications;
  }

  /** 快照先出，再向服务端要一次 /me（离线时保持快照）。 */
  private refresh(): void {
    const run = async (): Promise<void> => {
      try {
        await AuthService.get().refreshMe();
      } catch (error) {
        Logger.warn(TAG, 'refreshMe failed ' + JSON.stringify(error));
      }
      this.snapshot();
    };
    run();
  }

  private userName(): string {
    const user = this.user;
    if (user === null || user.nickname.length === 0) {
      return '未登录';
    }
    return user.nickname;
  }

  private shortCodeLine(): string {
    const user = this.user;
    if (user === null || user.shortCode.length === 0) {
      return '';
    }
    return '短号 ' + user.shortCode;
  }

  private avatarUrl(): string {
    const user = this.user;
    if (user === null) {
      return '';
    }
    const url: string | null = user.avatarUrl;
    return url === null ? '' : url;
  }

  private avatarText(): string {
    const name = this.userName();
    return name.length > 0 ? name.substring(0, 1) : '我';
  }

  private layerArea(sport: Sport): string {
    const area = layerOf(this.layers, sport).areaM2;
    return area <= 0 ? '0' : Format.area(area);
  }

  private layerSub(sport: Sport): string {
    const layer = layerOf(this.layers, sport);
    if (layer.areaM2 <= 0 || layer.territoryCount <= 0) {
      return '去绕一圈';
    }
    return layer.territoryCount + ' 块';
  }

  private currentSport(): Sport {
    return AppStore.get().selectedSport;
  }

  private toast(message: string): void {
    try {
      const options: promptAction.ShowToastOptions = { message: message };
      this.getUIContext().getPromptAction().showToast(options);
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  /** 卡片进对应层的排行榜（先填参数再压栈）。 */
  private openLeaderboard(sport: Sport): void {
    Nav.params.sport = sport;
    Nav.params.sportProvided = true;
    Nav.push(Nav.LEADERBOARD);
  }

  /** 列表里的排行榜不带运动层，页面回落到 AppStore.selectedSport。 */
  private openLeaderboardDefault(): void {
    Nav.params.sport = AppStore.get().selectedSport;
    Nav.params.sportProvided = false;
    Nav.push(Nav.LEADERBOARD);
  }

  private openNotifications(): void {
    Nav.push(Nav.NOTIFICATIONS);
  }

  private openPrivacy(): void {
    Nav.push(Nav.PRIVACY);
  }

  private openDeleteAccount(): void {
    Nav.push(Nav.DELETE_ACCOUNT);
  }

  private confirmLogout(): void {
    AlertDialog.show({
      title: '退出登录',
      message: '退出后，本机未结束的运动仍保留在这个账号下。',
      autoCancel: true,
      alignment: DialogAlignment.Center,
      primaryButton: {
        value: '取消',
        action: () => {
        }
      },
      secondaryButton: {
        value: '退出',
        fontColor: $r('app.color.danger'),
        action: () => {
          this.logout();
        }
      }
    });
  }

  private logout(): void {
    const run = async (): Promise<void> => {
      try {
        await AuthService.get().logout();
      } catch (error) {
        Logger.error(TAG, 'logout failed ' + JSON.stringify(error));
        this.toast('退出没有完成，请稍后重试');
      }
    };
    run();
  }

  private openEditor(): void {
    this.draft = this.userName() === '未登录' ? '' : this.userName();
    this.editing = true;
  }

  private closeEditor(): void {
    if (this.saving) {
      return;
    }
    this.editing = false;
    this.draft = '';
  }

  private canSave(): boolean {
    if (this.saving) {
      return false;
    }
    const name = this.draft.trim();
    return name.length >= 2 && name.length <= 16;
  }

  private saveNickname(): void {
    if (!this.canSave()) {
      return;
    }
    const name = this.draft.trim();
    const run = async (): Promise<void> => {
      this.saving = true;
      try {
        await AuthService.get().updateNickname(name);
      } catch (error) {
        this.saving = false;
        Logger.error(TAG, 'updateNickname failed ' + JSON.stringify(error));
        this.toast('昵称没有保存，请稍后重试');
        return;
      }
      this.saving = false;
      this.editing = false;
      this.draft = '';
      this.snapshot();
      this.toast('已保存');
    };
    run();
  }

  @Builder
  pageTitle() {
    Row() {
      Text('我的')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
      Blank()
    }
    .width('100%')
    .height(52)
    .padding({ left: 16, right: 16 })
  }

  @Builder
  avatar() {
    if (this.avatarUrl().length > 0) {
      Image(this.avatarUrl())
        .width(48)
        .height(48)
        .borderRadius(24)
        .objectFit(ImageFit.Cover)
    } else {
      Text(this.avatarText())
        .fontSize(20)
        .fontColor($r('app.color.ink'))
        .width(48)
        .height(48)
        .textAlign(TextAlign.Center)
        .borderRadius(24)
        .backgroundColor($r('app.color.line'))
    }
  }

  @Builder
  profileRow() {
    Row({ space: 12 }) {
      this.avatar()
      Column({ space: 2 }) {
        Row() {
          Text(this.userName())
            .fontSize(20)
            .fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.ink'))
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text('›')
            .fontSize(18)
            .fontColor($r('app.color.ink_secondary'))
            .margin({ left: 4 })
        }
        .height(28)

        Text(this.shortCodeLine())
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .height(56)
    .onClick(() => {
      this.openEditor();
    })
  }

  @Builder
  layerCard(sport: Sport) {
    Column({ space: 4 }) {
      Text(Format.sportName(sport))
        .fontSize(12)
        .fontColor($r('app.color.ink_secondary'))
      Text(this.layerArea(sport))
        .fontSize(16)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      Text(this.layerSub(sport))
        .fontSize(12)
        .fontColor($r('app.color.ink_secondary'))
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .alignItems(HorizontalAlign.Start)
    .padding(12)
    .borderRadius(12)
    .backgroundColor($r('app.color.sheet'))
    .borderWidth(1)
    .borderColor($r('app.color.line'))
    .layoutWeight(1)
    .onClick(() => {
      this.openLeaderboard(sport);
    })
  }

  /** 列表项的点击分发。用 key 而不是传函数，避免 @Builder 参数类型的兼容问题。 */
  private onEntryTap(key: string): void {
    if (key === 'leaderboard') {
      this.openLeaderboardDefault();
      return;
    }
    if (key === 'notifications') {
      this.openNotifications();
      return;
    }
    if (key === 'privacy') {
      this.openPrivacy();
      return;
    }
    if (key === 'logout') {
      this.confirmLogout();
      return;
    }
    if (key === 'delete') {
      this.openDeleteAccount();
    }
  }

  @Builder
  entryRow(key: string, label: string, danger: boolean, showBadge: boolean) {
    Row() {
      Text(label)
        .fontSize(16)
        .fontColor(danger ? $r('app.color.danger') : $r('app.color.ink'))
      Blank()
      if (showBadge && this.unread > 0) {
        Text(this.unread > 99 ? '99+' : String(this.unread))
          .fontSize(11)
          .fontColor(Palette.onLayer(this.currentSport()))
          .height(18)
          .constraintSize({ minWidth: 18 })
          .padding({ left: 5, right: 5 })
          .textAlign(TextAlign.Center)
          .borderRadius(9)
          .backgroundColor(Palette.layer(this.currentSport()))
          .margin({ right: 8 })
      }
      Text('›')
        .fontSize(20)
        .fontColor($r('app.color.ink_secondary'))
    }
    .width('100%')
    .height(48)
    .padding({ left: 16, right: 16 })
    .onClick(() => {
      this.onEntryTap(key);
    })
  }

  @Builder
  nicknamePanel() {
    Column({ space: 12 }) {
      Row() {
        Text('修改昵称')
          .fontSize(16)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.ink'))
        Blank()
        Text('取消')
          .fontSize(15)
          .fontColor($r('app.color.ink_secondary'))
          .height(40)
          .padding({ left: 8, right: 8 })
          .onClick(() => {
            this.closeEditor();
          })
      }
      .width('100%')
      .height(40)

      TextInput({ text: this.draft, placeholder: '2–16 个字符' })
        .maxLength(16)
        .fontSize(16)
        .fontColor($r('app.color.ink'))
        .height(44)
        .padding({ left: 12, right: 12 })
        .borderRadius(8)
        .backgroundColor($r('app.color.paper'))
        .onChange((value: string) => {
          this.draft = value;
        })

      Row() {
        Text(this.draft.length + '/16')
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
        Blank()
        Button('保存')
          .type(ButtonType.Normal)
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor(Palette.onLayer(this.currentSport()))
          .backgroundColor(Palette.layer(this.currentSport()))
          .height(40)
          .width(96)
          .borderRadius(20)
          .enabled(this.canSave())
          .opacity(this.canSave() ? 1 : 0.4)
          .onClick(() => {
            this.saveNickname();
          })
      }
      .width('100%')
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 16, bottom: 24 })
    .borderRadius({ topLeft: PANEL_RADIUS, topRight: PANEL_RADIUS })
    .backgroundColor($r('app.color.sheet'))
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column() {
        this.pageTitle()

        Scroll() {
          Column({ space: 16 }) {
            this.profileRow()

            Row({ space: 8 }) {
              this.layerCard(Sport.Run)
              this.layerCard(Sport.Ride)
              this.layerCard(Sport.Walk)
            }
            .width('100%')
            .alignItems(VerticalAlign.Top)

            Column() {
              this.entryRow('leaderboard', '排行榜', false, false)
              Divider()
                .color($r('app.color.line'))
                .strokeWidth(1)
              this.entryRow('notifications', '通知', false, true)
              Divider()
                .color($r('app.color.line'))
                .strokeWidth(1)
              this.entryRow('privacy', '隐私说明', false, false)
              Divider()
                .color($r('app.color.line'))
                .strokeWidth(1)
              this.entryRow('logout', '退出登录', false, false)
              Divider()
                .color($r('app.color.line'))
                .strokeWidth(1)
              this.entryRow('delete', '注销账号', true, false)
            }
            .width('100%')
            .borderRadius(12)
            .backgroundColor($r('app.color.sheet'))
            .clip(true)
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 4, bottom: 24 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
      }
      .width('100%')
      .height('100%')

      if (this.editing) {
        Column() {
        }
        .width('100%')
        .height('100%')
        .backgroundColor(Palette.rgba(Palette.INK, 0.4))
        .onClick(() => {
          this.closeEditor();
        })
        this.nicknamePanel()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.paper'))
  }
}
