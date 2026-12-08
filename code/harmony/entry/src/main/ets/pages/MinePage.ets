import { promptAction } from '@kit.ArkUI';
import { util } from '@kit.ArkTS';
import { fileIo as fs } from '@kit.CoreFileKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { Format } from '../common/Format';
import { Copy } from '../common/Copy';
import { AppVersion } from '../common/Version';
import { AppIcon } from '../components/AppIcon';
import { AppText } from '../components/AppText';
import { Layout22 } from '../common/DesignTokens';
import { ThemeService } from '../services/ThemeService';
import { FontSize, Palette, ThemeTokens } from '../common/Theme';
import { LayerSet, layerOf, emptyLayerSet, Sport, User } from '../common/Types';
import { AppStore } from '../services/AppStore';
import { AuthService } from '../services/AuthService';
import { Nav } from '../services/Nav';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';

const TAG: string = 'MinePage';
const PANEL_RADIUS: number = 20;
const MAX_AVATAR_BYTES: number = 2 * 1024 * 1024;

/** 服务端会再校验 magic，这里从文件头判断 MIME，避免把 PNG 当 JPEG 上传。 */
function avatarMimeOf(bytes: Uint8Array): string {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 &&
    bytes[2] === 0x4E && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 &&
    bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

function isPickCancel(error: Object): boolean {
  const text = JSON.stringify(error).toLowerCase();
  return text.includes('cancel') || text.includes('取消') || text.includes('13900012');
}

/**
 * 我的（UX 5.9 / FR-7）。HomePage 的第三段 Tab 内容，不使用 NavDestination。
 * 三层卡片可点，进对应运动层的排行榜；昵称一行进编辑面板。
 */
@Component
export struct MinePage {
  @Prop @Watch('onVisibleChanged') visible: boolean = true;
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State user: User | null = null;
  @State layers: LayerSet = emptyLayerSet();
  @State unread: number = 0;
  @State editing: boolean = false;
  @State draft: string = '';
  @State saving: boolean = false;
  @State uploadingAvatar: boolean = false;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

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
    if (layer.territoryCount > 0 && layer.areaM2 > 0) {
      return layer.territoryCount + ' 块';
    }
    if (layer.lostTotalM2 > 0) {
      // 圈到过、但现在一块都没有（被整块圈走或自己放弃了）：别写「去绕一圈」，
      // 那会让用户以为从来没圈成过。
      return Copy.layerLost(layer.lostTotalM2);
    }
    return '去绕一圈';
  }

  private currentSport(): Sport {
    return AppStore.get().selectedSport;
  }

  private totalAreaM2(): number {
    return layerOf(this.layers, Sport.Run).areaM2 +
      layerOf(this.layers, Sport.Ride).areaM2 +
      layerOf(this.layers, Sport.Walk).areaM2;
  }

  private totalTerritories(): number {
    return layerOf(this.layers, Sport.Run).territoryCount +
      layerOf(this.layers, Sport.Ride).territoryCount +
      layerOf(this.layers, Sport.Walk).territoryCount;
  }

  private totalDistanceM(): number {
    return layerOf(this.layers, Sport.Run).distanceM +
      layerOf(this.layers, Sport.Ride).distanceM +
      layerOf(this.layers, Sport.Walk).distanceM;
  }

  private totalSessions(): number {
    return layerOf(this.layers, Sport.Run).sessionCount +
      layerOf(this.layers, Sport.Ride).sessionCount +
      layerOf(this.layers, Sport.Walk).sessionCount;
  }

  private joinedDays(): number {
    const user = this.user;
    if (user === null || user.createdAt.length === 0) {
      return 0;
    }
    const start = Date.parse(user.createdAt);
    if (!Number.isFinite(start)) {
      return 0;
    }
    return Math.max(1, Math.ceil((Date.now() - start) / (24 * 60 * 60 * 1000)));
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

  private openFeedback(): void {
    Nav.push(Nav.FEEDBACK);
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
        fontColor: this.tokens().danger,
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

  /** 点头像：系统相册选一张图，压缩前限制 2 MB，再 base64 上传。 */
  private pickAvatar(): void {
    if (this.uploadingAvatar || this.user === null) {
      return;
    }
    const run = async (): Promise<void> => {
      let file: fs.File | null = null;
      this.uploadingAvatar = true;
      try {
        const options = new photoAccessHelper.PhotoSelectOptions();
        options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
        options.maxSelectNumber = 1;
        const result = await new photoAccessHelper.PhotoViewPicker().select(options);
        if (result.photoUris.length === 0) {
          return;
        }
        file = fs.openSync(result.photoUris[0], fs.OpenMode.READ_ONLY);
        const size = fs.statSync(file.fd).size;
        if (size <= 0) {
          this.toast('图片读取失败');
          return;
        }
        if (size > MAX_AVATAR_BYTES) {
          this.toast('头像不能超过 2 MB');
          return;
        }
        const buffer = new ArrayBuffer(size);
        fs.readSync(file.fd, buffer);
        const bytes = new Uint8Array(buffer);
        const mimeType = avatarMimeOf(bytes);
        const base64 = new util.Base64Helper().encodeToStringSync(bytes);
        await AuthService.get().updateAvatar(base64, mimeType);
        this.snapshot();
        this.toast('头像已更新');
      } catch (error) {
        Logger.warn(TAG, 'avatar upload failed ' + JSON.stringify(error));
        if (!isPickCancel(error)) {
          this.toast('头像没有更新，请稍后重试');
        }
      } finally {
        if (file !== null) {
          try {
            fs.closeSync(file.fd);
          } catch (error) {
            Logger.warn(TAG, 'avatar file close failed');
          }
        }
        this.uploadingAvatar = false;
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
      AppText({ text: '我的', role: 'h2', color: this.tokens().text })
      Blank()
    }
    .width('100%')
    .constraintSize({ minHeight: 52 })
    .padding({ left: 16, right: 16, top: 4, bottom: 4 })
  }

  @Builder
  avatar() {
    Stack() {
      if (this.avatarUrl().length > 0) {
        Image(this.avatarUrl())
          .width(48)
          .height(48)
          .borderRadius(24)
          .objectFit(ImageFit.Cover)
      } else {
        Text(this.avatarText())
          .fontSize(FontSize.TITLE)
          .fontColor(this.tokens().text)
          .width(48)
          .height(48)
          .textAlign(TextAlign.Center)
          .borderRadius(24)
          .backgroundColor(this.tokens().line)
      }
      if (this.uploadingAvatar) {
        Column() {
          LoadingProgress()
            .width(22)
            .height(22)
            .color(Color.White)
        }
        .width(48)
        .height(48)
        .borderRadius(24)
        .backgroundColor('#66000000')
      } else {
        Text('＋')
          .fontSize(FontSize.CAPTION)
          .fontWeight(FontWeight.Bold)
          .fontColor(Color.White)
          .width(20)
          .height(20)
          .textAlign(TextAlign.Center)
          .borderRadius(10)
          .backgroundColor(this.tokens().run)
          .borderWidth(2)
          .borderColor(this.tokens().canvas)
          .position({ x: 36, y: 36 })
      }
    }
    .width(56)
    .height(56)
    .onClick(() => {
      this.pickAvatar();
    })
  }

  @Builder
  profileRow() {
    Row({ space: 12 }) {
      this.avatar()
      Column({ space: 2 }) {
        Row() {
          Text(this.userName())
            .fontSize(FontSize.TITLE)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.tokens().text)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          AppIcon({ name: 'chevronRight', iconSize: 18, color: ThemeService.tokens().textSecondary })
        }
        .constraintSize({ minHeight: 28 })

        Text(this.shortCodeLine())
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
        if (this.joinedDays() > 0) {
          Text('加入第 ' + this.joinedDays().toString() + ' 天 · 总领地 ' +
            Format.area(this.totalAreaM2()) + ' · ' + this.totalTerritories().toString() + ' 块')
            .fontSize(FontSize.MICRO)
            .fontColor(this.tokens().textSecondary)
            .width('100%')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      .onClick(() => {
        this.openEditor();
      })
    }
    .width('100%')
    .constraintSize({ minHeight: 72 })
    .padding({ top: 4, bottom: 4 })
    .alignItems(VerticalAlign.Top)
  }

  @Builder
  layerRow(sport: Sport) {
    Column({ space: 4 }) {
      Row() {
        Text(Format.sportName(sport))
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().layer(sport))
        Blank()
        Text(this.layerArea(sport))
          .fontSize(FontSize.TITLE)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.tokens().text)
      }
      .width('100%')

      Text(this.layerSub(sport))
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
      Text('累计得 ' + Format.area(layerOf(this.layers, sport).gainedTotalM2) +
        ' · 累计失 ' + Format.area(layerOf(this.layers, sport).lostTotalM2) +
        ' · 当前 ' + Format.area(layerOf(this.layers, sport).areaM2))
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().text)
        .width('100%')
      Text(layerOf(this.layers, sport).sessionCount.toString() + ' 次运动 · 闭合 ' +
        layerOf(this.layers, sport).closedCount.toString() +
        ' · 总距离 ' + Format.distance(layerOf(this.layers, sport).distanceM))
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding(12)
    .borderRadius(12)
    .backgroundColor(this.tokens().overlay)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .onClick(() => {
      this.openLeaderboard(sport);
    })
  }

  @Builder
  layerCard(sport: Sport) {
    Column({ space: 4 }) {
      Text(Format.sportName(sport))
        .fontSize(FontSize.CAPTION)
        .fontColor(this.tokens().textSecondary)
      Text(this.layerArea(sport))
        .fontSize(FontSize.BODY)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.tokens().text)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      Text(this.layerSub(sport))
        .fontSize(FontSize.CAPTION)
        .fontColor(this.tokens().textSecondary)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .alignItems(HorizontalAlign.Start)
    .padding(12)
    .borderRadius(12)
    .backgroundColor(this.tokens().overlay)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .layoutWeight(1)
    .onClick(() => {
      this.openLeaderboard(sport);
    })
  }

  /** 列表项的点击分发。用 key 而不是传函数，避免 @Builder 参数类型的兼容问题。 */
  private onEntryTap(key: string): void {
    if (key === 'member') {
      Nav.push(Nav.MEMBER);
      return;
    }
    if (key === 'leaderboard') {
      this.openLeaderboardDefault();
      return;
    }
    if (key === 'lost') {
      Nav.push(Nav.LOST);
      return;
    }
    if (key === 'season') {
      Nav.push(Nav.SEASON);
      return;
    }
    if (key === 'passport') {
      Nav.push(Nav.PASSPORT);
      return;
    }
    if (key === 'notifications') {
      this.openNotifications();
      return;
    }
    if (key === 'settings') {
      Nav.push(Nav.SETTINGS);
      return;
    }
    if (key === 'feedback') {
      this.openFeedback();
      return;
    }
    if (key === 'privacy') {
      this.openPrivacy();
      return;
    }
    if (key === 'rules') {
      Nav.push(Nav.RULES);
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
  sectionLabel(text: string) {
    Text(text)
      .fontSize(FontSize.CAPTION)
      .fontColor(this.tokens().textSecondary)
      .width('100%')
      .margin({ top: 4 })
  }

  @Builder
  entryRow(key: string, label: string, danger: boolean, showBadge: boolean) {
    Row() {
      AppText({ text: label, role: 'body', color: danger ? this.tokens().danger : this.tokens().text })
      Blank()
      if (showBadge && this.unread > 0) {
        Text(this.unread > 99 ? '99+' : String(this.unread))
          .fontSize(FontSize.MICRO)
          .fontColor(ThemeService.tokens().onLayer(this.currentSport()))
          .height(18)
          .constraintSize({ minWidth: 18 })
          .padding({ left: 5, right: 5 })
          .textAlign(TextAlign.Center)
          .borderRadius(9)
          .backgroundColor(ThemeService.tokens().layer(this.currentSport()))
          .margin({ right: 8 })
      }
      AppIcon({ name: 'chevronRight', iconSize: 18, color: ThemeService.tokens().textSecondary })
    }
    .width('100%')
    .constraintSize({ minHeight: 56 })
    .padding({ left: 16, right: 16, top: 6, bottom: 6 })
    .onClick(() => {
      this.onEntryTap(key);
    })
  }

  @Builder
  nicknamePanel() {
    Column({ space: 12 }) {
      Row() {
        Text('修改昵称')
          .fontSize(FontSize.BODY)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().text)
        Blank()
        Text('取消')
          .fontSize(FontSize.SMALL)
          .fontColor(this.tokens().textSecondary)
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
        .fontSize(FontSize.BODY)
        .fontColor(this.tokens().text)
        .height(44)
        .padding({ left: 12, right: 12 })
        .borderRadius(8)
        .backgroundColor(this.tokens().surface)
        .onChange((value: string) => {
          this.draft = value;
        })

      Row() {
        Text(this.draft.length + '/16')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
        Blank()
        Button('保存')
          .type(ButtonType.Normal)
          .fontSize(FontSize.SMALL)
          .fontWeight(FontWeight.Medium)
          .fontColor(ThemeService.tokens().onLayer(this.currentSport()))
          .backgroundColor(ThemeService.tokens().layer(this.currentSport()))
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
    .backgroundColor(this.tokens().overlay)
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column() {
        this.pageTitle()

        Scroll() {
          Column({ space: 16 }) {
            this.profileRow()

            Text('三层仪表盘')
              .fontSize(FontSize.CAPTION)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
            Column({ space: 8 }) {
              this.layerRow(Sport.Run)
              this.layerRow(Sport.Ride)
              this.layerRow(Sport.Walk)
            }
            .width('100%')

            this.sectionLabel('我的记录')
            Column() {
              this.entryRow('member', '会员与作品', false, false)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('leaderboard', '排行榜', false, false)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('season', '赛季', false, false)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('passport', '印章护照', false, false)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('lost', '失地', false, false)
            }
            .width('100%')
            .borderRadius(12)
            .backgroundColor(this.tokens().overlay)
            .clip(true)

            this.sectionLabel('消息与设置')
            Column() {
              this.entryRow('rules', Copy.rulesEntry(), false, false)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('notifications', '通知', false, true)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('settings', '设置', false, false)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('feedback', '问题与建议', false, false)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('privacy', '隐私说明', false, false)
            }
            .width('100%')
            .borderRadius(12)
            .backgroundColor(this.tokens().overlay)
            .clip(true)

            this.sectionLabel('账号')
            Column() {
              this.entryRow('logout', '退出登录', false, false)
              Divider()
                .color(this.tokens().line)
                .strokeWidth(1)
              this.entryRow('delete', '注销账号', true, false)
            }
            .width('100%')
            .borderRadius(12)
            .backgroundColor(this.tokens().overlay)
            .clip(true)

            Text('圈地运动 ' + AppVersion.NAME + ' (' + AppVersion.CODE + ')')
              .fontSize(FontSize.MICRO)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
              .textAlign(TextAlign.Center)
              .margin({ top: 4 })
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
        .backgroundColor(Palette.rgba(ThemeService.tokens().text, 0.4))
        .onClick(() => {
          this.closeEditor();
        })
        this.nicknamePanel()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(this.tokens().canvas)
  }
}
