import { promptAction } from '@kit.ArkUI';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { Palette } from '../common/Theme';
import { TerritoryResult } from '../common/Types';
import { EmptyState } from '../components/EmptyState';
import { AppConfig } from '../services/Config';
import { LocalSession } from '../services/LocalSession';
import { Nav } from '../services/Nav';
import { RecordsService } from '../services/RecordsService';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';

const TAG: string = 'RecordsPage';

/**
 * 记录列表（UX 5.7 / FR-6）。
 * 既是 HomePage 的 Tab 内容，也可能被当作普通页面渲染，因此不使用 NavDestination，
 * 由 HomePage 通过 visible 通知“当前是否在前台”。
 */
@Component
export struct RecordsPage {
  @Prop @Watch('onVisibleChanged') visible: boolean = true;
  @State sessions: LocalSession[] = [];
  @State loaded: boolean = false;

  aboutToAppear(): void {
    EventBus.on(Events.SESSIONS, this.onSessionsChanged);
    this.load();
  }

  aboutToDisappear(): void {
    EventBus.off(Events.SESSIONS, this.onSessionsChanged);
  }

  onVisibleChanged(): void {
    if (this.visible) {
      this.load();
    }
  }

  private onSessionsChanged = (payload: string): void => {
    this.load();
  };

  private load(): void {
    const run = async (): Promise<void> => {
      try {
        const list = await RecordsService.get().list(AppConfig.RECORD_PAGE_SIZE);
        this.sessions = list;
      } catch (error) {
        Logger.error(TAG, 'list failed ' + JSON.stringify(error));
      }
      this.loaded = true;
    };
    run();
  }

  private toast(message: string): void {
    try {
      const options: promptAction.ShowToastOptions = { message: message };
      this.getUIContext().getPromptAction().showToast(options);
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  /** 先填参数再压栈（CONTRACTS 13）。 */
  private openDetail(item: LocalSession): void {
    Nav.params.recordId = item.id;
    Nav.push(Nav.RECORD_DETAIL);
  }

  /** 空记录的「去地图」：切 Tab；如果本页是压栈进来的，先清回根页。 */
  private goMap(): void {
    AppStorage.setOrCreate<number>('homeTabIndex', 0);
    if (Nav.canGoBack()) {
      Nav.clearToRoot();
    }
  }

  private confirmDelete(item: LocalSession): void {
    AlertDialog.show({
      title: '删除记录',
      message: Copy.deleteRecord(),
      autoCancel: true,
      alignment: DialogAlignment.Center,
      primaryButton: {
        value: '取消',
        action: () => {
        }
      },
      secondaryButton: {
        value: '删除',
        fontColor: $r('app.color.danger'),
        action: () => {
          this.remove(item);
        }
      }
    });
  }

  private remove(item: LocalSession): void {
    const run = async (): Promise<void> => {
      try {
        await RecordsService.get().delete(item.id);
      } catch (error) {
        Logger.error(TAG, 'delete failed ' + JSON.stringify(error));
        this.toast('删除没有完成，请稍后重试');
        return;
      }
      this.load();
    };
    run();
  }

  /** startedAtMs 转 ISO，交给 Format.recordTime。 */
  private startedIso(item: LocalSession): string {
    if (item.startedAtMs <= 0) {
      return '';
    }
    try {
      return new Date(item.startedAtMs).toISOString();
    } catch (error) {
      return '';
    }
  }

  @Builder
  pageTitle() {
    Row() {
      Text('记录')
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
  recordCell(item: LocalSession) {
    Row({ space: 12 }) {
      Circle({ width: 8, height: 8 })
        .fill(Palette.layer(item.sport))
        .margin({ top: 7 })
      Column({ space: 4 }) {
        Row() {
          Text(Format.sportName(item.sport))
            .fontSize(16)
            .fontColor($r('app.color.ink'))
          Blank()
          Text(Format.recordTime(this.startedIso(item)))
            .fontSize(13)
            .fontColor($r('app.color.ink_secondary'))
        }
        .width('100%')

        Text(Format.distance(item.distanceM) + ' · ' + Format.durationShort(item.durationS))
          .fontSize(13)
          .fontColor($r('app.color.ink_secondary'))

        if (item.pendingSync) {
          Text('领地待确认')
            .fontSize(13)
            .fontColor($r('app.color.pending'))
        } else if (item.result === TerritoryResult.Granted) {
          Text('已圈地  ' + Format.signedArea(item.netGainM2))
            .fontSize(13)
            .fontColor(Palette.layer(item.sport))
        } else {
          Text(Format.resultShort(item.result))
            .fontSize(13)
            .fontColor($r('app.color.ink_secondary'))
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
    .backgroundColor($r('app.color.paper'))
    .onClick(() => {
      this.openDetail(item);
    })
  }

  @Builder
  deleteAction(item: LocalSession) {
    Row() {
      Text('删除')
        .fontSize(15)
        .fontColor(Palette.WHITE)
        .textAlign(TextAlign.Center)
        .width(72)
        .height('100%')
        .borderRadius(8)
        .backgroundColor($r('app.color.danger'))
        .onClick(() => {
          this.confirmDelete(item);
        })
    }
    .height('100%')
    .padding({ left: 8, right: 16, top: 8, bottom: 8 })
  }

  build() {
    Column() {
      this.pageTitle()

      if (this.sessions.length > 0) {
        List() {
          ForEach(this.sessions, (item: LocalSession) => {
            ListItem() {
              this.recordCell(item)
            }
            .swipeAction({
              end: {
                builder: () => {
                  this.deleteAction(item)
                }
              }
            })
          }, (item: LocalSession) => item.id + ':' + item.result + ':' + (item.pendingSync ? 'p' : 'd'))
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .divider({ strokeWidth: 1, color: $r('app.color.line'), startMargin: 36, endMargin: 16 })
      } else if (this.loaded) {
        Column() {
          EmptyState({
            message: Copy.emptyRecords(),
            actionLabel: '去地图',
            onAction: () => {
              this.goMap();
            }
          })
        }
        .width('100%')
        .layoutWeight(1)
      } else {
        Column() {
        }
        .width('100%')
        .layoutWeight(1)
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.paper'))
  }
}
