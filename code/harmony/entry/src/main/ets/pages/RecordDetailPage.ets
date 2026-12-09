import { promptAction } from '@kit.ArkUI';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { FontSize, Palette, Space } from '../common/Theme';
import { PrimaryButton } from '../components/PrimaryButton';
import { SettlementService } from '../services/SettlementService';
import { Geometry, Sport, TerritoryResult, TrackPoint } from '../common/Types';
import { EmptyState } from '../components/EmptyState';
import { MapBridge, MapCanvas } from '../components/MapCanvas';
import { AppConfig } from '../services/Config';
import { LocalSession, SessionCodec } from '../services/LocalSession';
import { Nav } from '../services/Nav';
import { RecordsService } from '../services/RecordsService';
import { EventBus, Events } from '../utils/EventBus';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { AppIcon } from '../components/AppIcon';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'RecordDetailPage';
const MAP_HEIGHT: number = 320;

/** 记录详情（UX 5.8 / FR-6）。只画本人轨迹，发放时实心画出结算新增的领地。 */
@Component
export struct RecordDetailPage {
  @State session: LocalSession | null = null;
  @State points: TrackPoint[] = [];
  @State geometry: Geometry | null = null;
  @State loaded: boolean = false;
  @State retrying: boolean = false;
  private recordId: string = '';
  private bridge: MapBridge | null = null;
  private deleting: boolean = false;

  aboutToAppear(): void {
    this.recordId = Nav.params.recordId;
    EventBus.on(Events.SESSIONS, this.onSessionsChanged);
    this.load();
  }

  aboutToDisappear(): void {
    EventBus.off(Events.SESSIONS, this.onSessionsChanged);
  }

  private onSessionsChanged = (payload: string): void => {
    if (this.deleting) {
      return;
    }
    this.load();
  };

  private load(): void {
    const run = async (): Promise<void> => {
      let detail: LocalSession | null = null;
      try {
        detail = await RecordsService.get().detail(this.recordId);
      } catch (error) {
        Logger.error(TAG, 'detail failed ' + JSON.stringify(error));
        detail = null;
      }
      if (this.deleting) {
        return;
      }
      this.loaded = true;
      if (detail === null) {
        return;
      }
      this.session = detail;
      this.points = SessionCodec.decodePoints(detail.pointsJson);
      this.geometry = this.parseGeometry(detail.geometryJson);
      this.renderMap();
    };
    run();
  }

  /** geometryJson 统一按 MultiPolygon 读取（common/Types.ets）。 */
  private parseGeometry(json: string): Geometry | null {
    if (json.length === 0) {
      return null;
    }
    try {
      const geo = JSON.parse(json) as Geometry;
      if (geo === null || geo.coordinates.length === 0) {
        return null;
      }
      return geo;
    } catch (error) {
      Logger.warn(TAG, 'geometry parse failed');
      return null;
    }
  }

  private current(): LocalSession {
    const session = this.session;
    if (session === null) {
      return new LocalSession();
    }
    return session;
  }

  /** 地图就绪与数据就绪先后不定，两边都调这里。 */
  private renderMap(): void {
    const session = this.session;
    const bridge = this.bridge;
    if (session === null || bridge === null) {
      return;
    }
    if (this.points.length > 0) {
      bridge.fitPoints(this.points, 120);
      // 回看记录：暂停/丢星造成的分段连成一条线，避免地图上出现断点。
      bridge.drawTrack(this.points, session.sport, false, true);
    }
    if (this.geometry !== null && session.result === TerritoryResult.Granted) {
      bridge.drawPreview(this.geometry, session.sport, false);
    }
  }

  private paceValue(session: LocalSession): string {
    const moving = session.movingDurationS > 0 ? session.movingDurationS : session.durationS;
    if (session.sport === Sport.Ride) {
      return Format.speedFrom(session.distanceM, moving);
    }
    return Format.paceFrom(session.distanceM, moving);
  }

  private resultValue(session: LocalSession): string {
    if (session.pendingSync) {
      return '待确认';
    }
    if (session.result === TerritoryResult.Granted) {
      return '已圈地';
    }
    return Format.resultShort(session.result);
  }

  /** 待确认记录的重试入口：网络恢复后由用户手动补提交。 */
  private async retrySettle(): Promise<void> {
    if (this.retrying) {
      return;
    }
    this.retrying = true;
    try {
      await SettlementService.get().submit(this.recordId);
    } finally {
      this.retrying = false;
    }
    this.toast('已重新提交，结果以服务端为准');
  }

  private confirmDelete(): void {
    if (this.session === null) {
      return;
    }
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
        fontColor: ThemeService.tokens().danger,
        action: () => {
          this.remove();
        }
      }
    });
  }

  private remove(): void {
    const run = async (): Promise<void> => {
      this.deleting = true;
      try {
        await RecordsService.get().delete(this.recordId);
      } catch (error) {
        this.deleting = false;
        Logger.error(TAG, 'delete failed ' + JSON.stringify(error));
        this.toast('删除没有完成，请稍后重试');
        return;
      }
      Nav.pop();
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

  /** 圈成了（有领地）才给分享入口：分享的是这块地的战报卡。 */
  private canShare(): boolean {
    const item = this.session;
    return item !== null && item.result === TerritoryResult.Granted && item.territoryId.length > 0;
  }

  private openBattleReport(): void {
    const item = this.session;
    if (item === null || item.territoryId.length === 0) {
      return;
    }
    Nav.params.territoryId = item.territoryId;
    Nav.push(Nav.BATTLE_REPORT);
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      Text('记录详情')
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .margin({ left: 4 })
      Blank()
      if (this.canShare()) {
        Stack({ alignContent: Alignment.Center }) {
          AppIcon({ name: 'share', iconSize: 22, color: ThemeService.tokens().text })
        }
        .width(44)
        .height(44)
        .accessibilityText('分享战报')
        .onClick(() => {
          this.openBattleReport();
        })
      }
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  summaryCell(label: string, value: string) {
    Column({ space: 4 }) {
      Text(label)
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
      Text(value)
        .fontSize(FontSize.BODY)
        .fontColor(ThemeService.tokens().text)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .alignItems(HorizontalAlign.Start)
    .layoutWeight(1)
  }

  @Builder
  body(session: LocalSession) {
    Column({ space: 12 }) {
      Column() {
        MapCanvas({
          initialLat: AppConfig.DEFAULT_LAT,
          initialLng: AppConfig.DEFAULT_LNG,
          initialZoom: 15,
          myLocationEnabled: false,
          onReady: (bridge: MapBridge) => {
            this.bridge = bridge;
            this.renderMap();
          }
        })
      }
      .width('100%')
      .height(MAP_HEIGHT)
      .borderRadius(12)
      .clip(true)

      Row({ space: 12 }) {
        this.summaryCell('距离', Format.distance(session.distanceM))
        this.summaryCell('时长', Format.durationShort(session.durationS))
      }
      .width('100%')

      Row({ space: 12 }) {
        this.summaryCell(session.sport === Sport.Ride ? '速度' : '配速', this.paceValue(session))
        this.summaryCell('领地结果', this.resultValue(session))
      }
      .width('100%')

      if (session.gainedFromOthersM2 > 0) {
        Text('从他人获得 ' + Format.area(session.gainedFromOthersM2))
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
      }

      if (session.result === TerritoryResult.Granted && !session.pendingSync) {
        Text('净增 ' + Format.signedArea(session.netGainM2))
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().layer(session.sport))
      }

      if (!session.pendingSync && session.result === TerritoryResult.Open) {
        Text(Copy.unclosedExplain())
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
        Row({ space: Space.S }) {
          Text('去地图再跑一圈')
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().text)
            .constraintSize({ minHeight: 36 })
            .padding({ left: 16, right: 16, top: 8, bottom: 8 })
            .borderRadius(18)
            .borderWidth(1)
            .borderColor(ThemeService.tokens().line)
            .onClick(() => {
              AppStorage.setOrCreate<number>('homeTabIndex', 0);
              if (Nav.canGoBack()) {
                Nav.clearToRoot();
              }
            })
          Text(Copy.openRules())
            .fontSize(FontSize.CAPTION)
            .fontColor(ThemeService.tokens().textSecondary)
            .constraintSize({ minHeight: 36 })
            .padding({ left: 16, right: 16, top: 8, bottom: 8 })
            .borderRadius(18)
            .borderWidth(1)
            .borderColor(ThemeService.tokens().line)
            .onClick(() => {
              Nav.push(Nav.RULES);
            })
        }
        .width('100%')
        .margin({ top: Space.S })
      }

      if (session.pendingSync) {
        Column() {
          PrimaryButton({
            label: this.retrying ? '正在重新确认…' : '重新确认领地',
            isEnabled: !this.retrying,
            fillColor: ThemeService.tokens().layer(session.sport),
            textColor: ThemeService.tokens().onLayer(session.sport),
            onTap: () => {
              this.retrySettle();
            }
          })
        }
        .width('100%')
        .margin({ top: Space.M })

        Text('网络恢复后点这里重新提交；服务端结果为准。')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().textSecondary)
          .width('100%')
          .margin({ top: Space.XS })
      }
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
    .padding({ left: 16, right: 16, top: 8 })
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()

        if (this.session !== null) {
          Scroll() {
            this.body(this.current())
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
        } else if (this.loaded) {
          Column() {
            EmptyState({
              message: '这条记录已经不在了。'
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

        Row() {
          Text('删除记录')
            .fontSize(FontSize.SMALL)
            .fontColor(ThemeService.tokens().danger)
            .height(48)
            .onClick(() => {
              this.confirmDelete();
            })
        }
        .width('100%')
        .justifyContent(FlexAlign.Center)
        .padding({ bottom: 8 })
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
