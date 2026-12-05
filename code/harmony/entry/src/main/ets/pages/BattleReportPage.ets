import { componentSnapshot } from '@kit.ArkUI';
import { systemShare } from '@kit.ShareKit';
import { uniformTypeDescriptor } from '@kit.ArkData';
import { image } from '@kit.ImageKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { common } from '@kit.AbilityKit';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { Format } from '../common/Format';
import { Palette, Space } from '../common/Theme';
import { Territory } from '../common/Types';
import { Nav } from '../services/Nav';
import { TerritoryService } from '../services/TerritoryService';
import { Logger } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';
import { ElasticSwitch } from '../components/ElasticSwitch';

const TAG: string = 'BattleReportPage';
const CARD_W: number = 360;
const CARD_H: number = 480;

/** FR-17：领地战报卡预览与保存到相册。 */
@Component
export struct BattleReportPage {
  @State territory: Territory | null = null;
  @State loading: boolean = true;
  @State failed: boolean = false;
  @State showNickname: boolean = true;
  @State saving: boolean = false;
  @State cardReady: boolean = false;

  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);

  aboutToAppear(): void {
    this.load();
  }

  private load(): void {
    const id = Nav.params.territoryId;
    if (id.length === 0) {
      this.failed = true;
      this.loading = false;
      return;
    }
    const run = async (): Promise<void> => {
      this.loading = true;
      this.failed = false;
      try {
        this.territory = await TerritoryService.get().detail(id);
        this.drawSilhouette();
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  private drawSilhouette(): void {
    if (!this.cardReady || this.territory === null) {
      return;
    }
    this.ctx.clearRect(0, 0, CARD_W, CARD_H);
    const territory = this.territory;
    let minLng = Number.POSITIVE_INFINITY;
    let maxLng = Number.NEGATIVE_INFINITY;
    let minLat = Number.POSITIVE_INFINITY;
    let maxLat = Number.NEGATIVE_INFINITY;
    for (const polygon of territory.geometry.coordinates) {
      for (const ring of polygon) {
        for (const point of ring) {
          minLng = Math.min(minLng, point[0]);
          maxLng = Math.max(maxLng, point[0]);
          minLat = Math.min(minLat, point[1]);
          maxLat = Math.max(maxLat, point[1]);
        }
      }
    }
    if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) {
      return;
    }
    const spanLng = Math.max(1e-7, maxLng - minLng);
    const spanLat = Math.max(1e-7, maxLat - minLat);
    const scale = Math.min((CARD_W - 72) / spanLng, (CARD_H - 120) / spanLat);
    const offsetX = (CARD_W - spanLng * scale) / 2;
    const offsetY = 54 + (CARD_H - 120 - spanLat * scale) / 2;
    this.ctx.fillStyle = ThemeService.tokens().layer(territory.sport);
    this.ctx.globalAlpha = 0.88;
    for (const polygon of territory.geometry.coordinates) {
      for (const ring of polygon) {
        if (ring.length < 3) {
          continue;
        }
        this.ctx.beginPath();
        for (let i = 0; i < ring.length; i++) {
          const x = offsetX + (ring[i][0] - minLng) * scale;
          const y = offsetY + (maxLat - ring[i][1]) * scale;
          if (i === 0) {
            this.ctx.moveTo(x, y);
          } else {
            this.ctx.lineTo(x, y);
          }
        }
        this.ctx.closePath();
        this.ctx.fill();
      }
    }
    this.ctx.globalAlpha = 1;
  }

  private toast(message: string): void {
    try {
      this.getUIContext().getPromptAction().showToast({ message: message, duration: 2000 });
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  /** 把战报卡渲成 1080×1440 的 JPEG：卡片 360×480 vp，按 3 倍截图。 */
  private async renderCardFile(): Promise<string> {
    const pixelMap = await componentSnapshot.get('battleCard', {
      scale: 3,
      waitUntilRenderFinished: true
    });
    const packer = image.createImagePacker();
    const data = await packer.packing(pixelMap, { format: 'image/jpeg', quality: 95 });
    const context = getContext(this) as common.UIAbilityContext;
    const path = context.cacheDir + '/battle-' + Date.now().toString() + '.jpg';
    const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE);
    fs.writeSync(file.fd, data);
    fs.closeSync(file.fd);
    return path;
  }

  private saveCard(): void {
    if (this.saving || this.territory === null) {
      return;
    }
    const run = async (): Promise<void> => {
      this.saving = true;
      try {
        const path = await this.renderCardFile();
        const context = getContext(this) as common.UIAbilityContext;
        const helper = photoAccessHelper.getPhotoAccessHelper(context);
        const uri = fileUri.getUriFromPath(path);
        await helper.showAssetsCreationDialog([uri], [{
          title: '圈地运动战报',
          fileNameExtension: 'jpg',
          photoType: photoAccessHelper.PhotoType.IMAGE
        }]);
        this.toast('战报卡已保存');
      } catch (error) {
        Logger.warn(TAG, 'save failed ' + JSON.stringify(error));
        this.toast('保存没有完成，请重试');
      } finally {
        this.saving = false;
      }
    };
    run();
  }

  /** 系统分享面板：把同一张 1080×1440 卡片直接分享出去。 */
  private shareCard(): void {
    if (this.saving || this.territory === null) {
      return;
    }
    const run = async (): Promise<void> => {
      this.saving = true;
      try {
        const path = await this.renderCardFile();
        const context = getContext(this) as common.UIAbilityContext;
        const record: systemShare.SharedRecord = {
          utd: uniformTypeDescriptor.UniformDataType.JPEG,
          uri: fileUri.getUriFromPath(path),
          title: '圈地运动战报',
          description: this.territory !== null ? this.territory.name : ''
        };
        const controller = new systemShare.ShareController(new systemShare.SharedData(record));
        await controller.show(context, {
          selectionMode: systemShare.SelectionMode.SINGLE,
          previewMode: systemShare.SharePreviewMode.DEFAULT
        });
      } catch (error) {
        Logger.warn(TAG, 'share failed ' + JSON.stringify(error));
        this.toast('分享没有完成，请重试');
      } finally {
        this.saving = false;
      }
    };
    run();
  }

  @Builder
  card() {
    Stack() {
      Canvas(this.ctx)
        .width(CARD_W)
        .height(CARD_H)
        .onReady(() => {
          this.cardReady = true;
          this.drawSilhouette();
        })
      Column({ space: 4 }) {
        Row() {
          Text('圈地运动')
            .fontSize(10)
            .fontColor('#A9B3AC')
          Blank()
          Text('制图局')
            .fontSize(10)
            .fontColor('#A9B3AC')
        }
        .width('100%')
        Text(this.territory !== null && this.territory.name.length > 0
          ? this.territory.name : '未命名领地')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .fontColor(Palette.PAPER)
          .width('100%')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(Format.area(this.territory !== null ? this.territory.areaM2 : 0))
          .fontSize(28)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.territory !== null ? ThemeService.tokens().layer(this.territory.sport) : ThemeService.tokens().run)
          .width('100%')
        Blank()
        if (this.showNickname && this.territory !== null) {
          Text(this.territory.owner.nickname + ' · ' + this.territory.owner.shortCode)
            .fontSize(12)
            .fontColor(Palette.PAPER)
            .width('100%')
        }
        Text(this.territory !== null ? Format.chineseDate(this.territory.acquiredAt) : '')
          .fontSize(11)
          .fontColor('#A9B3AC')
          .width('100%')
      }
      .alignItems(HorizontalAlign.Start)
      .width('100%')
      .height('100%')
      .padding(20)
    }
    .width(CARD_W)
    .height(CARD_H)
    .borderRadius(18)
    .backgroundColor('#17211B')
    .clip(true)
    .id('battleCard')
  }

  build() {
    NavDestination() {
      Column() {
        Row() {
          Text('‹')
            .fontSize(26)
            .fontColor(ThemeService.tokens().text)
            .width(40)
            .height(40)
            .textAlign(TextAlign.Center)
            .onClick(() => {
              Nav.pop();
            })
          Text('战报卡')
            .fontSize(20)
            .fontWeight(FontWeight.Bold)
            .fontColor(ThemeService.tokens().text)
            .margin({ left: 4 })
          Blank()
        }
        .width('100%')
        .height(52)
        .padding({ left: 8, right: 16 })

        if (this.loading) {
          Column() {
            LoadingProgress()
              .width(32)
              .height(32)
              .color(ThemeService.tokens().textSecondary)
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.failed || this.territory === null) {
          Column({ space: 12 }) {
            Text('这块领地的战报暂时打不开')
              .fontSize(15)
              .fontColor(ThemeService.tokens().text)
            Text('返回')
              .fontSize(14)
              .fontColor(ThemeService.tokens().text)
              .height(40)
              .padding({ left: 16, right: 16 })
              .borderRadius(20)
              .borderWidth(1)
              .borderColor(ThemeService.tokens().line)
              .onClick(() => {
                Nav.pop();
              })
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else {
          Scroll() {
            Column({ space: 16 }) {
              this.card()
              Row() {
                Text('显示昵称 / 短号')
                  .fontSize(14)
                  .fontColor(ThemeService.tokens().text)
                Blank()
                ElasticSwitch({
                  isOn: this.showNickname,
                  onChanged: (value: boolean) => {
                    this.showNickname = value;
                  }
                })
              }
              .width('100%')
              .padding({ left: 16, right: 16 })

              Row({ space: 10 }) {
                Text('保存到相册')
                  .fontSize(15)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(ThemeService.tokens().text)
                  .height(48)
                  .layoutWeight(1)
                  .textAlign(TextAlign.Center)
                  .borderRadius(24)
                  .backgroundColor(ThemeService.tokens().surface)
                  .onClick(() => {
                    this.saveCard();
                  })
                Text(this.saving ? '正在处理…' : '分享')
                  .fontSize(15)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(ThemeService.tokens().canvas)
                  .height(48)
                  .layoutWeight(1)
                  .textAlign(TextAlign.Center)
                  .borderRadius(24)
                  .backgroundColor(ThemeService.tokens().text)
                  .onClick(() => {
                    this.shareCard();
                  })
              }
              .width('100%')
              Text('战报卡只包含领地剪影与面积，不含轨迹点或精确位置。')
                .fontSize(11)
                .fontColor(ThemeService.tokens().textSecondary)
                .width('100%')
                .textAlign(TextAlign.Center)
            }
            .padding({ left: 16, right: 16, bottom: 24 })
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor(ThemeService.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
