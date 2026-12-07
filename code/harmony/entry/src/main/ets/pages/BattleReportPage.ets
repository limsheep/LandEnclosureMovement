import { componentSnapshot } from '@kit.ArkUI';
import { systemShare } from '@kit.ShareKit';
import { uniformTypeDescriptor } from '@kit.ArkData';
import { image } from '@kit.ImageKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { common } from '@kit.AbilityKit';
import { fileIo as fs, fileUri } from '@kit.CoreFileKit';
import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { FontSize, Palette } from '../common/Theme';
import { Geo } from '../common/Geo';
import { Territory, Sport } from '../common/Types';
import { ApiClient } from '../services/ApiClient';
import { EmblemItem } from '../services/ApiModels';
import { Nav } from '../services/Nav';
import { TerritoryService } from '../services/TerritoryService';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { ThemeService } from '../services/ThemeService';
import { ElasticSwitch } from '../components/ElasticSwitch';
import { BattleMapCapture, BattleMapStore } from '../services/BattleMapStore';

const TAG: string = 'BattleReportPage';
const CARD_W: number = 360;
const CARD_H: number = 480;

const STYLE_DISPATCH: number = 0;
const STYLE_SURVEY: number = 1;

const INK: string = '#17211B';
const PAPER: string = '#F4F1EA';
const SURVEY_BG: string = '#F2F6F3';
const SURVEY_PLOT: string = '#F7FAF8';
const METER_R: number = 6371008.8;

/** 把领地环按等比缩放进卡片里的一块矩形。 */
class CardFit {
  scale: number = 1;
  offsetX: number = 0;
  offsetY: number = 0;
  minLng: number = 0;
  maxLat: number = 0;
}

/** FR-17：领地战报卡。两套风格：战报（默认）与测绘图版。 */
@Component
export struct BattleReportPage {
  @State territory: Territory | null = null;
  @State loading: boolean = true;
  @State failed: boolean = false;
  @State showNickname: boolean = true;
  @State saving: boolean = false;
  @State style: number = STYLE_DISPATCH;
  @State emblems: EmblemItem[] = [];
  @State useMap: boolean = false;
  private capture: BattleMapCapture | null = null;

  private dispatchReady: boolean = false;
  private surveyReady: boolean = false;
  private plotReady: boolean = false;

  private dispatchSettings: RenderingContextSettings = new RenderingContextSettings(true);
  private dispatchCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.dispatchSettings);
  private surveySettings: RenderingContextSettings = new RenderingContextSettings(true);
  private surveyCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.surveySettings);
  private plotSettings: RenderingContextSettings = new RenderingContextSettings(true);
  private plotCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.plotSettings);

  aboutToAppear(): void {
    this.capture = BattleMapStore.read();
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
        try {
          const passport = await ApiClient.get().passport();
          this.emblems = passport.emblems;
        } catch (error) {
          Logger.warn(TAG, 'emblems failed ' + JSON.stringify(error));
        }
        this.redraw();
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  private accent(): string {
    const sport = this.territory !== null ? this.territory.sport : null;
    return sport !== null ? ThemeService.tokens().layer(sport) : ThemeService.tokens().run;
  }

  private displayName(): string {
    if (this.territory !== null && this.territory.name.length > 0) {
      return this.territory.name;
    }
    return '未命名领地';
  }

  /** 徽记在数据里是 id（如 earth），展示用的是护照里对应的字。 */
  private emblem(): string {
    if (this.territory === null || this.territory.emblem.length === 0) {
      return '';
    }
    for (const item of this.emblems) {
      if (item.id === this.territory.emblem) {
        return item.name;
      }
    }
    return '';
  }

  private ownerText(): string {
    if (this.territory === null || !this.showNickname) {
      return Copy.battleAnonymous();
    }
    return this.territory.owner.nickname + ' · ' + this.territory.owner.shortCode;
  }

  private dateText(): string {
    return this.territory !== null ? Format.chineseDate(this.territory.acquiredAt) : '';
  }

  private areaKm2(): string {
    if (this.territory === null) {
      return '0.00';
    }
    return (Math.max(0, this.territory.areaM2) / 1000000).toFixed(2);
  }

  private areaExact(): string {
    if (this.territory === null) {
      return '0';
    }
    return Format.thousands(Math.round(Math.max(0, this.territory.areaM2)));
  }

  /** 期号由领地 id 派生：同一块地永远同一号，换设备也一样。 */
  private serialNo(): string {
    if (this.territory === null || this.territory.id.length === 0) {
      return '000';
    }
    let hash = 7;
    const id = this.territory.id;
    for (let i = 0; i < id.length; i++) {
      hash = (hash * 31 + id.charCodeAt(i)) % 997;
    }
    return (hash + 1).toString().padStart(3, '0');
  }

  private outerRing(): number[][] {
    if (this.territory === null) {
      return [];
    }
    return Geo.outerRing(this.territory.geometry);
  }

  /** 地图截图可用吗：要有图，也要有外环在图片里的坐标。 */
  private mapReady(): boolean {
    return this.useMap && this.capture !== null && this.capture.image !== null &&
      this.capture.points.length >= 3;
  }

  /**
   * 卡片里要画的环。开「圈内地图」时用截图里的归一化坐标（x 当经度、y 取反当纬度），
   * 轮廓与底图就能严丝合缝；否则用真实经纬度。
   */
  private cardRing(): number[][] {
    if (this.mapReady() && this.capture !== null) {
      const ring: number[][] = [];
      for (const point of this.capture.points) {
        ring.push([point[0], 1 - point[1]]);
      }
      return ring;
    }
    return this.outerRing();
  }

  /** 把地图截图按外环裁出来，铺进卡片的那块矩形。 */
  private paintMap(ctx: CanvasRenderingContext2D, ring: number[][], box: CardFit): void {
    if (this.capture === null || this.capture.image === null || this.capture.points.length < 3) {
      return;
    }
    const info = this.capture.image.getImageInfoSync();
    if (info.size.width <= 0 || info.size.height <= 0) {
      return;
    }
    let uMin = 1;
    let uMax = 0;
    let vMin = 1;
    let vMax = 0;
    for (const point of this.capture.points) {
      uMin = Math.min(uMin, point[0]);
      uMax = Math.max(uMax, point[0]);
      vMin = Math.min(vMin, point[1]);
      vMax = Math.max(vMax, point[1]);
    }
    if (uMax <= uMin || vMax <= vMin) {
      return;
    }
    ctx.save();
    this.traceRing(ctx, ring, box);
    ctx.clip();
    ctx.drawImage(this.capture.image,
      uMin * info.size.width, vMin * info.size.height,
      (uMax - uMin) * info.size.width, (vMax - vMin) * info.size.height,
      box.offsetX, box.offsetY, (uMax - uMin) * box.scale, (vMax - vMin) * box.scale);
    ctx.restore();
  }

  private haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLng = (lng2 - lng1) * toRad;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * METER_R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /** 外环周长，米。与结算时的口径一致（球面近似）。 */
  private perimeterM(): number {
    const ring = this.outerRing();
    if (ring.length < 3) {
      return 0;
    }
    let total = 0;
    for (let i = 0; i < ring.length; i++) {
      const current = ring[i];
      const next = ring[(i + 1) % ring.length];
      total += this.haversine(current[1], current[0], next[1], next[0]);
    }
    return total;
  }

  private perimeterText(): string {
    return Format.thousands(Math.round(this.perimeterM()));
  }

  private fit(ring: number[][], x: number, y: number, width: number, height: number): CardFit {
    const result = new CardFit();
    let minLng = Number.POSITIVE_INFINITY;
    let maxLng = Number.NEGATIVE_INFINITY;
    let minLat = Number.POSITIVE_INFINITY;
    let maxLat = Number.NEGATIVE_INFINITY;
    for (const point of ring) {
      minLng = Math.min(minLng, point[0]);
      maxLng = Math.max(maxLng, point[0]);
      minLat = Math.min(minLat, point[1]);
      maxLat = Math.max(maxLat, point[1]);
    }
    if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) {
      return result;
    }
    const spanLng = Math.max(1e-7, maxLng - minLng);
    const spanLat = Math.max(1e-7, maxLat - minLat);
    const scale = Math.min(width / spanLng, height / spanLat);
    result.scale = scale;
    result.minLng = minLng;
    result.maxLat = maxLat;
    result.offsetX = x + (width - spanLng * scale) / 2;
    result.offsetY = y + (height - spanLat * scale) / 2;
    return result;
  }

  private traceRing(ctx: CanvasRenderingContext2D, ring: number[][], box: CardFit): void {
    if (ring.length < 3) {
      return;
    }
    ctx.beginPath();
    for (let i = 0; i < ring.length; i++) {
      const x = box.offsetX + (ring[i][0] - box.minLng) * box.scale;
      const y = box.offsetY + (box.maxLat - ring[i][1]) * box.scale;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.closePath();
  }

  private redraw(): void {
    if (this.style === STYLE_DISPATCH) {
      this.drawDispatch();
    } else {
      this.drawSurveyGrid();
      this.drawSurveyPlot();
    }
  }

  /** 战报：暗底红光 + 白描斜线填充的领地剪影。 */
  private drawDispatch(): void {
    if (!this.dispatchReady) {
      return;
    }
    const ctx = this.dispatchCtx;
    ctx.clearRect(0, 0, CARD_W, CARD_H);
    const glow = ctx.createRadialGradient(-30, -20, 8, 70, 70, 330);
    glow.addColorStop(0, 'rgba(226,61,43,0.36)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    const ring = this.cardRing();
    if (ring.length < 3) {
      return;
    }
    const box = this.fit(ring, 176, 44, 172, 208);
    this.traceRing(ctx, ring, box);
    ctx.save();
    ctx.clip();
    if (this.mapReady()) {
      this.paintMap(ctx, ring, box);
      this.traceRing(ctx, ring, box);
      ctx.fillStyle = 'rgba(23,33,27,0.34)';
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(244,241,234,0.26)';
      ctx.lineWidth = 1;
      for (let x = -CARD_H; x < CARD_W + CARD_H; x += 5) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + CARD_H, CARD_H);
        ctx.stroke();
      }
    }
    ctx.restore();
    this.traceRing(ctx, ring, box);
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  /** 测绘图版：网格底。 */
  private drawSurveyGrid(): void {
    if (!this.surveyReady) {
      return;
    }
    const ctx = this.surveyCtx;
    ctx.clearRect(0, 0, CARD_W, CARD_H);
    ctx.strokeStyle = 'rgba(23,33,27,0.07)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= CARD_W; x += 13.5) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CARD_H);
      ctx.stroke();
    }
    for (let y = 0; y <= CARD_H; y += 13.5) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CARD_W, y);
      ctx.stroke();
    }
  }

  /** 测绘图版：图框里的领地多边形。 */
  private drawSurveyPlot(): void {
    if (!this.plotReady) {
      return;
    }
    const ctx = this.plotCtx;
    ctx.clearRect(0, 0, 316, 200);
    const ring = this.cardRing();
    if (ring.length < 3) {
      return;
    }
    const box = this.fit(ring, 26, 20, 264, 158);
    this.traceRing(ctx, ring, box);
    if (this.mapReady()) {
      this.paintMap(ctx, ring, box);
    } else {
      ctx.fillStyle = this.accent();
      ctx.globalAlpha = 0.14;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = this.accent();
    ctx.lineWidth = 3;
    ctx.stroke();
    let sumX = 0;
    let sumY = 0;
    for (const point of ring) {
      sumX += box.offsetX + (point[0] - box.minLng) * box.scale;
      sumY += box.offsetY + (box.maxLat - point[1]) * box.scale;
    }
    ctx.fillStyle = this.accent();
    ctx.beginPath();
    ctx.arc(sumX / ring.length, sumY / ring.length, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  private toast(message: string): void {
    try {
      this.getUIContext().getPromptAction().showToast({ message: message, duration: 2000 });
    } catch (error) {
      Logger.warn(TAG, 'toast failed');
    }
  }

  /** 把卡片渲成 1080×1440 的 JPEG：卡片 360×480 vp，按 3 倍截图。 */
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
        // 系统只是先建一条空资源，必须把卡片内容写进去，否则图库里看不到图。
        const targets = await helper.showAssetsCreationDialog([uri], [{
          title: '圈地运动战报_' + Date.now().toString(),
          fileNameExtension: 'jpg',
          photoType: photoAccessHelper.PhotoType.IMAGE
        }]);
        if (targets.length === 0) {
          this.toast(Copy.battleSaveEmpty());
          return;
        }
        const source = fs.openSync(uri, fs.OpenMode.READ_ONLY);
        try {
          for (const target of targets) {
            const dest = fs.openSync(target, fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
            try {
              fs.copyFileSync(source.fd, dest.fd);
            } finally {
              fs.closeSync(dest);
            }
          }
        } finally {
          fs.closeSync(source);
        }
        this.toast(Copy.battleSaved());
      } catch (error) {
        Logger.warn(TAG, 'save failed ' + JSON.stringify(error));
        this.toast(Copy.battleSaveFailed());
      } finally {
        this.saving = false;
      }
    };
    run();
  }

  /** 系统分享面板：把当前风格的卡片直接分享出去。 */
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
  statsCell(label: string, value: string) {
    Column({ space: 5 }) {
      Text(label)
        .fontSize(FontSize.MICRO)
        .letterSpacing(2)
        .fontColor('#99F4F1EA')
      Text(value)
        .fontSize(FontSize.SMALL)
        .fontWeight(FontWeight.Bold)
        .fontColor(PAPER)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .alignItems(HorizontalAlign.Start)
    .layoutWeight(1)
  }

  /** 风格一：战报（暗底、巨号面积、白描剪影）。 */
  @Builder
  dispatchCard() {
    Stack({ alignContent: Alignment.TopStart }) {
      Canvas(this.dispatchCtx)
        .width(CARD_W)
        .height(CARD_H)
        .onReady(() => {
          this.dispatchReady = true;
          this.drawDispatch();
        })
      Text(this.serialNo())
        .fontSize(FontSize.NUMERAL_XL)
        .fontWeight(FontWeight.Bold)
        .fontColor('#0AF4F1EA')
        .position({ x: 198, y: 300 })
      Stack()
        .width(CARD_W - 38)
        .height(CARD_H - 38)
        .borderWidth(1)
        .borderColor('#33F4F1EA')
        .position({ x: 19, y: 19 })

      Row() {
        Text('圈 地 运 动')
          .fontSize(FontSize.MICRO)
          .letterSpacing(2.2)
          .fontColor('#B3F4F1EA')
        Blank()
        Text(Copy.battleSerial(this.serialNo()))
          .fontSize(FontSize.MICRO)
          .letterSpacing(1)
          .fontColor(this.accent())
      }
      .width(CARD_W - 48)
      .position({ x: 24, y: 24 })

      Text(this.areaKm2())
        .fontSize(FontSize.NUMERAL)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.accent())
        .position({ x: 22, y: 44 })
      Text(Copy.battleSquareKilometers())
        .fontSize(FontSize.SMALL)
        .letterSpacing(5)
        .fontColor('#CCF4F1EA')
        .position({ x: 26, y: 148 })

      Row({ space: 8 }) {
        if (this.emblem().length > 0) {
          Stack() {
            Text(this.emblem())
              .fontSize(FontSize.SMALL)
              .fontWeight(FontWeight.Bold)
              .fontColor('#FFFFFF')
          }
          .width(29)
          .height(29)
          .borderRadius(4)
          .backgroundColor(this.accent())
        }

        Text(this.displayName())
          .fontSize(FontSize.HEADLINE)
          .fontWeight(FontWeight.Bold)
          .fontColor(PAPER)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .width(CARD_W - 48)
      .position({ x: 24, y: 178 })

      Text(Copy.battleHolder())
        .fontSize(FontSize.MICRO)
        .letterSpacing(2)
        .fontColor('#99F4F1EA')
        .position({ x: 24, y: 240 })
      Text(this.ownerText())
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Bold)
        .fontColor(PAPER)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width(196)
        .position({ x: 84, y: 234 })
      Text(this.dateText())
        .fontSize(FontSize.MICRO)
        .fontColor('#CCF4F1EA')
        .textAlign(TextAlign.End)
        .width(90)
        .position({ x: 246, y: 237 })

      Row() {
        this.statsCell(Copy.battleArea(), this.areaExact() + ' m²')
        Divider()
          .vertical(true)
          .height(22)
          .strokeWidth(1)
          .color('#33F4F1EA')
          .margin({ left: 10, right: 10 })
        this.statsCell(Copy.battlePerimeter(), this.perimeterText() + ' m')
        Divider()
          .vertical(true)
          .height(22)
          .strokeWidth(1)
          .color('#33F4F1EA')
          .margin({ left: 10, right: 10 })
        this.statsCell(Copy.battleStatus(), Copy.battleSealed())
      }
      .width(CARD_W - 48)
      .height(50)
      .border({ width: { top: 1, bottom: 1 }, color: '#33F4F1EA' })
      .position({ x: 24, y: 262 })

      Text(Copy.battleTagline())
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Bold)
        .fontColor('#CCF4F1EA')
        .position({ x: 24, y: 404 })
      Row() {
        Text(Copy.battleMaker())
          .fontSize(FontSize.MICRO)
          .letterSpacing(1.4)
          .fontColor('#80F4F1EA')
        Blank()
        Text(Copy.battleSerialShort(this.serialNo()))
          .fontSize(FontSize.MICRO)
          .letterSpacing(1.4)
          .fontColor('#80F4F1EA')
      }
      .width(CARD_W - 48)
      .position({ x: 24, y: 434 })
    }
    .width(CARD_W)
    .height(CARD_H)
    .borderRadius(18)
    .backgroundColor(INK)
    .clip(true)
    .id('battleCard')
  }

  @Builder
  surveyCell(label: string, value: string) {
    Column({ space: 5 }) {
      Text(label)
        .fontSize(FontSize.MICRO)
        .letterSpacing(2.2)
        .fontColor('#8817211B')
      Text(value)
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Bold)
        .fontColor(INK)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .alignItems(HorizontalAlign.Start)
    .layoutWeight(1)
  }

  /** 风格二：测绘图版（网格、图框、图名区）。 */
  @Builder
  surveyCard() {
    Stack({ alignContent: Alignment.TopStart }) {
      Canvas(this.surveyCtx)
        .width(CARD_W)
        .height(CARD_H)
        .onReady(() => {
          this.surveyReady = true;
          this.drawSurveyGrid();
        })

      Row() {
        Text(Copy.battleSurveyTitle())
          .fontSize(FontSize.CAPTION)
          .fontWeight(FontWeight.Bold)
          .fontColor(INK)
        Blank()
        Text(Copy.battleSurveyMaker())
          .fontSize(FontSize.MICRO)
          .fontColor('#9917211B')
      }
      .width(CARD_W - 44)
      .position({ x: 22, y: 18 })

      Stack({ alignContent: Alignment.TopStart }) {
        Canvas(this.plotCtx)
          .width(316)
          .height(200)
          .onReady(() => {
            this.plotReady = true;
            this.drawSurveyPlot();
          })
        Text(Copy.battleSurveyScale())
          .fontSize(FontSize.MICRO)
          .fontColor('#CC17211B')
          .padding({ left: 5, right: 5, top: 2, bottom: 2 })
          .backgroundColor(SURVEY_PLOT)
          .borderWidth(1)
          .borderColor('#3317211B')
          .position({ x: 10, y: 8 })
        Text(Copy.battleSurveyNorth())
          .fontSize(FontSize.MICRO)
          .letterSpacing(1)
          .fontColor('#9917211B')
          .position({ x: 286, y: 8 })
        Text(Copy.battleSurveyPerimeter(this.perimeterText()))
          .fontSize(FontSize.MICRO)
          .fontColor('#CC17211B')
          .padding({ left: 5, right: 5, top: 2, bottom: 2 })
          .backgroundColor(SURVEY_PLOT)
          .borderWidth(1)
          .borderColor('#3317211B')
          .position({ x: 226, y: 168 })
      }
      .width(316)
      .height(200)
      .borderWidth(1)
      .borderColor('#3317211B')
      .backgroundColor(SURVEY_PLOT)
      .position({ x: 22, y: 50 })
      .clip(true)

      Row() {
        this.surveyCell(Copy.battleSerialLabel(), this.serialNo())
        Divider()
          .vertical(true)
          .height(26)
          .strokeWidth(1)
          .color('#3317211B')
          .margin({ left: 8, right: 8 })
        this.surveyCell(Copy.battleArea(), this.areaKm2() + ' km²')
        Divider()
          .vertical(true)
          .height(26)
          .strokeWidth(1)
          .color('#3317211B')
          .margin({ left: 8, right: 8 })
        this.surveyCell(Copy.battlePerimeter(), this.perimeterText() + ' m')
      }
      .width(CARD_W - 44)
      .height(50)
      .border({ width: { top: 1, bottom: 1 }, color: '#3317211B' })
      .position({ x: 22, y: 258 })

      Text(Copy.battleSurveyNote())
        .fontSize(FontSize.MICRO)
        .lineHeight(11)
        .fontColor('#8017211B')
        .width(250)
        .position({ x: 22, y: 326 })

      Stack()
        .width(CARD_W - 44)
        .height(2)
        .backgroundColor(INK)
        .position({ x: 22, y: 386 })

      Text(this.displayName())
        .fontSize(FontSize.HEADLINE)
        .fontWeight(FontWeight.Bold)
        .fontColor(INK)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width(150)
        .position({ x: 22, y: 398 })
      Text(this.areaExact())
        .fontSize(FontSize.HERO)
        .fontWeight(FontWeight.Bold)
        .fontColor(INK)
        .textAlign(TextAlign.End)
        .width(196)
        .position({ x: 142, y: 390 })
      Text(Copy.battleSquareMeters())
        .fontSize(FontSize.MICRO)
        .letterSpacing(2)
        .fontColor('#9917211B')
        .textAlign(TextAlign.End)
        .width(196)
        .position({ x: 142, y: 432 })
      Text(this.ownerText() + ' · ' + this.dateText())
        .fontSize(7.5)
        .fontColor('#9917211B')
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width(210)
        .position({ x: 22, y: 424 })

      Row() {
        Row({ space: 4 }) {
          Text('')
            .width(5)
            .height(5)
            .backgroundColor(this.accent())
          Text(Copy.battleLegend(Format.sportName(this.territory !== null ? this.territory.sport : Sport.Run)))
            .fontSize(FontSize.MICRO)
            .fontColor('#9917211B')
        }
        Blank()
        Text(this.areaKm2() + ' km²')
          .fontSize(FontSize.MICRO)
          .fontColor('#9917211B')
      }
      .width(CARD_W - 44)
      .position({ x: 22, y: 452 })
    }
    .width(CARD_W)
    .height(CARD_H)
    .borderRadius(18)
    .backgroundColor(SURVEY_BG)
    .clip(true)
    .id('battleCard')
  }

  @Builder
  styleChip(label: string, value: number) {
    Text(label)
      .fontSize(FontSize.CAPTION)
      .fontWeight(this.style === value ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.style === value ? ThemeService.tokens().canvas : ThemeService.tokens().text)
      .height(34)
      .padding({ left: 14, right: 14 })
      .borderRadius(17)
      .backgroundColor(this.style === value ? ThemeService.tokens().text : ThemeService.tokens().surface)
      .onClick(() => {
        if (this.style !== value) {
          this.style = value;
        }
      })
  }

  build() {
    NavDestination() {
      Column() {
        Row() {
          BackButton()
          Text('战报卡')
            .fontSize(FontSize.TITLE)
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
              .fontSize(FontSize.SMALL)
              .fontColor(ThemeService.tokens().text)
            Text('返回')
              .fontSize(FontSize.SMALL)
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
              Row() {
                Text(Copy.battleStyleLabel())
                  .fontSize(FontSize.CAPTION)
                  .fontColor(ThemeService.tokens().textSecondary)
                Blank()
                Row({ space: 8 }) {
                  this.styleChip(Copy.battleStyleDispatch(), STYLE_DISPATCH)
                  this.styleChip(Copy.battleStyleSurvey(), STYLE_SURVEY)
                }
              }
              .width('100%')
              .padding({ left: 16, right: 16 })

              if (this.style === STYLE_DISPATCH) {
                this.dispatchCard()
              } else {
                this.surveyCard()
              }

              Row() {
                Text('圈内地图')
                  .fontSize(FontSize.SMALL)
                  .fontColor(ThemeService.tokens().text)
                Blank()
                ElasticSwitch({
                  isOn: this.useMap,
                  onChanged: (value: boolean) => {
                    this.useMap = value;
                    this.redraw();
                  }
                })
              }
              .width('100%')
              .padding({ left: 16, right: 16 })

              if (this.capture === null) {
                Text('这次没拿到地图：从地图上点块领地进来，就带底图了')
                  .fontSize(FontSize.MICRO)
                  .fontColor(ThemeService.tokens().textSecondary)
                  .width('100%')
                  .padding({ left: 16, right: 16 })
              }

              Row() {
                Text('显示昵称 / 短号')
                  .fontSize(FontSize.SMALL)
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
                  .fontSize(FontSize.SMALL)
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
                  .fontSize(FontSize.SMALL)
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
              Text(Copy.battleSilhouetteOnly())
                .fontSize(FontSize.MICRO)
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
