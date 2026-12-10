import { MapComponent, mapCommon, map } from '@kit.MapKit';
import { AsyncCallback, BusinessError } from '@kit.BasicServicesKit';
import { image } from '@kit.ImageKit';
import { BattleMapCapture } from '../services/BattleMapStore';
import { TrackPoint, Territory, Geometry, Sport } from '../common/Types';
import { Motion22 } from '../common/DesignTokens';
import { FontSize, Palette } from '../common/Theme';
import { Coord } from '../common/Coord';
import { Geo } from '../common/Geo';
import { AppConfig } from '../services/Config';
import { ChangeItem } from '../services/ApiModels';
import { Logger } from '../utils/Logger';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'MapBridge';

/** 地图上的一块领地，mapPolygon 与 territoryId 一一对应。 */
class TerritoryOverlay {
  polygon: map.MapPolygon | null = null;
  territoryId: string = '';
}

/** 一条按 segment 分组的轨迹折线；追加点时用 setPoints 原地更新。 */
class TrackOverlay {
  segment: number = 0;
  polyline: map.MapPolyline | null = null;
  pointCount: number = 0;
  pendingLatLngs: mapCommon.LatLng[] | null = null;
}

/** 候选领地标签：自己的优先，其次按名字长度稳定排序。 */
class LabelCandidate {
  latitude: number = 0;
  longitude: number = 0;
  text: string = '';
  own: boolean = false;
}

/**
 * 地图操作桥。页面在 onReady 里拿到实例，此后只调这里的方法。
 * 所有坐标进入地图前从 WGS84 转 GCJ-02，查询视野时再转回 WGS84。
 */
export class MapBridge {
  private controller: map.MapComponentController | null = null;
  private eventManager: map.MapEventManager | null = null;
  private territories: TerritoryOverlay[] = [];
  private ownMarkers: map.Marker[] = [];
  private labelMarkers: map.Marker[] = [];
  /** 本次重绘已占用的标签矩形 [left, top, right, bottom]，单位为屏幕 px。 */
  private labelRects: number[][] = [];
  private changePolygons: map.MapPolygon[] = [];
  private trackOverlays: TrackOverlay[] = [];
  private trackSeq: number = 0;
  private meMarker: map.Marker | null = null;
  /** 战报卡截图期间为 true：不再往地图上添图层，避免刚藏完又被一轮刷新画回来。 */
  private shotMode: boolean = false;
  /** 截图前最后一次画在地图上的数据，恢复时按它重画。 */
  private shotTerritories: Territory[] = [];
  private shotChanges: ChangeItem[] = [];
  private shotSport: Sport = Sport.Run;
  private shotOwnUserId: string = '';
  /** 轨迹起点（绿）与终点（红）标记；终点随运动中最后一个点移动。 */
  private startMarker: map.Marker | null = null;
  private endMarker: map.Marker | null = null;
  private startMarkerPending: boolean = false;
  private endMarkerPending: boolean = false;
  /** 方向标朝向（度，正北 0，顺时针）。 */
  private endHeadingDeg: number = 0;
  private pendingEndLatLng: mapCommon.LatLng | null = null;
  private trackMarkerEpoch: number = 0;
  private widthPx: number = 360;
  private heightPx: number = 780;
  private ready: boolean = false;
  private renderSeq: number = 0;
  /** 程序化 moveTo/animateCamera 也会触发 cameraMoveStart，用它区分用户拖动。 */
  private programmaticMoveUntilMs: number = 0;
  /** 最近一次程序化移动的时刻，供页面在 cameraIdle 里忽略自己造成的位移。 */
  private lastProgrammaticMoveMs: number = 0;
  private lastZoom: number = AppConfig.DEFAULT_ZOOM;
  private onTerritoryClick: (id: string) => void = (id: string) => {
  };
  private onCameraIdle: (bbox: number[], zoom: number) => void = (bbox: number[], zoom: number) => {
  };
  private onUserDrag: () => void = () => {
  };
  /** cameraIdle 等待者：战报截图要等镜头停稳再拍，避免拍到动画中间态。 */
  private idleWaiters: Array<() => void> = [];

  bind(controller: map.MapComponentController, eventManager: map.MapEventManager,
    onTerritoryClick: (id: string) => void, onCameraIdle: (bbox: number[], zoom: number) => void,
    onUserDrag: () => void): void {
    this.controller = controller;
    this.eventManager = eventManager;
    this.onTerritoryClick = onTerritoryClick;
    this.onCameraIdle = onCameraIdle;
    this.onUserDrag = onUserDrag;
    this.ready = true;
    this.applyControls();
    this.registerEvents();
  }

  isReady(): boolean {
    return this.ready;
  }

  /**
   * 最近 windowMs 内是否由我们自己移动过相机。
   * 页面据此在 cameraIdle 里区分「镜头是我们推的」和「用户拖的」，避免跟随被误判关闭。
   */
  isProgrammaticMoveRecent(windowMs: number): boolean {
    return this.lastProgrammaticMoveMs > 0 && Date.now() - this.lastProgrammaticMoveMs <= windowMs;
  }

  /**
   * 等下一次 cameraIdle；超时返回 false。
   * 战报截图不能固定 sleep：慢机 800ms 还在动画里，拍到的轮廓与底图会错位。
   */
  waitForCameraIdle(timeoutMs: number): Promise<boolean> {
    if (this.controller === null) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      let settled = false;
      let finish: (idle: boolean) => void = (_idle: boolean) => {
      };
      const waiter: () => void = () => {
        finish(true);
      };
      finish = (idle: boolean): void => {
        if (settled) {
          return;
        }
        settled = true;
        this.idleWaiters = this.idleWaiters.filter((item: () => void) => item !== waiter);
        resolve(idle);
      };
      this.idleWaiters.push(waiter);
      setTimeout(() => {
        finish(false);
      }, timeoutMs);
    });
  }

  private resolveIdleWaiters(): void {
    if (this.idleWaiters.length === 0) {
      return;
    }
    const waiters = this.idleWaiters;
    this.idleWaiters = [];
    for (const waiter of waiters) {
      waiter();
    }
  }

  /** 当前相机纬度/缩放下的米/像素，用于比例尺。 */
  metersPerPixel(): number {
    if (this.controller === null) {
      return 1;
    }
    try {
      const camera = this.controller.getCameraPosition();
      const lat = camera.target.latitude;
      return 156543.03392 * Math.cos(lat * Math.PI / 180) /
        Math.pow(2, camera.zoom);
    } catch (error) {
      return 1;
    }
  }

  setViewportSize(widthVp: number, heightVp: number): void {
    this.widthPx = vp2px(widthVp);
    this.heightPx = vp2px(heightVp);
  }

  private applyControls(): void {
    if (this.controller === null) {
      return;
    }
    try {
      this.controller.setZoomControlsEnabled(false);
      this.controller.setMyLocationControlsEnabled(false);
      this.controller.setCompassControlsEnabled(false);
      this.controller.setScaleControlsEnabled(false);
      this.controller.setBuildingEnabled(false);
    } catch (error) {
      Logger.warn(TAG, 'applyControls failed ' + JSON.stringify(error));
    }
  }

  private registerEvents(): void {
    if (this.eventManager === null) {
      return;
    }
    this.eventManager.on('polygonClick', (polygon: map.MapPolygon) => {
      try {
        for (const overlay of this.territories) {
          if (overlay.polygon === polygon) {
            this.onTerritoryClick(overlay.territoryId);
            return;
          }
        }
      } catch (error) {
        Logger.error(TAG, 'polygonClick failed: ' + JSON.stringify(error));
      }
    });
    this.eventManager.on('cameraIdle', () => {
      const box = this.viewport();
      if (box !== null) {
        this.onCameraIdle(box, this.lastZoom);
      }
      this.resolveIdleWaiters();
    });
    this.eventManager.on('cameraMoveStart', () => {
      if (Date.now() < this.programmaticMoveUntilMs) {
        return;
      }
      this.onUserDrag();
    });
  }

  /** 视野包围盒 [minLng, minLat, maxLng, maxLat]，WGS84。 */
  viewport(): number[] | null {
    if (this.controller === null) {
      return null;
    }
    try {
      const projection = this.controller.getProjection();
      const nw = projection.fromScreenLocation({ positionX: 0, positionY: 0 });
      const se = projection.fromScreenLocation({ positionX: this.widthPx, positionY: this.heightPx });
      const nwWgs = Coord.gcj02ToWgs84(nw.latitude, nw.longitude);
      const seWgs = Coord.gcj02ToWgs84(se.latitude, se.longitude);
      const camera = this.controller.getCameraPosition();
      this.lastZoom = camera.zoom;
      return [
        Math.min(nwWgs[1], seWgs[1]),
        Math.min(nwWgs[0], seWgs[0]),
        Math.max(nwWgs[1], seWgs[1]),
        Math.max(nwWgs[0], seWgs[0])
      ];
    } catch (error) {
      Logger.warn(TAG, 'viewport failed ' + JSON.stringify(error));
      return null;
    }
  }

  /** 领地外环在屏幕上的像素坐标 [[x, y]]，用来把地图截图裁进卡片。 */
  ringToScreen(ring: number[][]): number[][] {
    if (this.controller === null) {
      return [];
    }
    const points: number[][] = [];
    try {
      const projection = this.controller.getProjection();
      for (const point of ring) {
        const gcj = Coord.wgs84ToGcj02(point[1], point[0]);
        const screen: mapCommon.MapPoint = projection.toScreenLocation({
          latitude: gcj[0],
          longitude: gcj[1]
        });
        points.push([screen.positionX, screen.positionY]);
      }
    } catch (error) {
      Logger.warn(TAG, 'ringToScreen failed ' + JSON.stringify(error));
      return [];
    }
    return points;
  }

  /** 截图前先把自家图层藏起来：卡片上要的是干净底图，不是 app 的染色多边形和定位点。 */
  private hideOverlaysForShot(): void {
    for (const overlay of this.territories) {
      if (overlay.polygon !== null) {
        overlay.polygon.setVisible(false);
      }
    }
    for (const marker of this.ownMarkers) {
      marker.setVisible(false);
    }
    for (const marker of this.labelMarkers) {
      marker.setVisible(false);
    }
    for (const polygon of this.changePolygons) {
      polygon.setVisible(false);
    }
    if (this.meMarker !== null) {
      this.meMarker.setVisible(false);
    }
    this.setMyLocationEnabled(false);
  }

  private restoreOverlaysAfterShot(): void {
    for (const overlay of this.territories) {
      if (overlay.polygon !== null) {
        overlay.polygon.setVisible(true);
      }
    }
    for (const marker of this.ownMarkers) {
      marker.setVisible(true);
    }
    for (const marker of this.labelMarkers) {
      marker.setVisible(true);
    }
    for (const polygon of this.changePolygons) {
      polygon.setVisible(true);
    }
    if (this.meMarker !== null) {
      this.meMarker.setVisible(true);
    }
    this.setMyLocationEnabled(true);
  }

  /**
   * 战报卡截图用的干净底图：藏掉自家图层、期间不再新增，拍完再按缓存重画。
   */
  async setShotMode(hidden: boolean): Promise<void> {
    this.shotMode = hidden;
    if (hidden) {
      this.hideOverlaysForShot();
      return;
    }
    this.restoreOverlaysAfterShot();
    if (this.shotTerritories.length > 0) {
      this.drawTerritories(this.shotTerritories, this.shotSport, this.shotOwnUserId);
    }
    if (this.shotChanges.length > 0) {
      this.drawChanges(this.shotChanges);
    }
  }

  /** 等图层的显示状态落到画面上，再拍。 */
  private async pauseForShot(): Promise<void> {
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve();
      }, 160);
    });
  }

  /**
   * 拍一张当前地图，并记下外环在图片里的归一化坐标（0–1）。
   * 战报卡用它把真实地图裁进领地轮廓；拿不到就返回 null，卡片退回剪影画法。
   */
  async captureTerritory(ring: number[][]): Promise<BattleMapCapture | null> {
    if (this.controller === null || ring.length < 3) {
      return null;
    }
    let shot: image.PixelMap | null = null;
    await this.setShotMode(true);
    try {
      await this.pauseForShot();
      // 归一化坐标必须和这一张截图对应：等图层状态落稳后再取投影。
      const screen = this.ringToScreen(ring);
      if (screen.length < 3) {
        return null;
      }
      shot = await this.controller.snapshot();
      const info = shot.getImageInfoSync();
      Logger.info(TAG, 'map snapshot ' + info.size.width.toString() + 'x' + info.size.height.toString() +
        ' view ' + this.widthPx.toString() + 'x' + this.heightPx.toString());
      const points: number[][] = [];
      for (const point of screen) {
        const u = point[0] / this.widthPx;
        const v = point[1] / this.heightPx;
        if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) {
          // 轮廓有一部分在屏幕外，裁出来会是黑的；交给页面重新 fit 后重试。
          Logger.warn(TAG, 'map capture out of viewport');
          return null;
        }
        points.push([u, v]);
      }
      const capture = new BattleMapCapture();
      capture.image = shot;
      capture.points = points;
      capture.width = info.size.width;
      capture.height = info.size.height;
      capture.stamp = Date.now();
      Logger.info(TAG, 'map capture ok points=' + points.length.toString() +
        ' size=' + capture.width.toString() + 'x' + capture.height.toString());
      return capture;
    } catch (error) {
      Logger.warn(TAG, 'map snapshot failed ' + JSON.stringify(error));
      return null;
    } finally {
      await this.setShotMode(false);
    }
  }

  moveTo(lat: number, lng: number, zoom: number, animate: boolean): void {
    if (this.controller === null) {
      return;
    }
    const gcj = Coord.wgs84ToGcj02(lat, lng);
    const position: mapCommon.CameraPosition = {
      target: { latitude: gcj[0], longitude: gcj[1] },
      zoom: zoom
    };
    try {
      this.programmaticMoveUntilMs = Date.now() + 700;
      this.lastProgrammaticMoveMs = Date.now();
      const update: map.CameraUpdate = map.newCameraPosition(position);
      if (animate) {
        this.controller.animateCamera(update, Motion22.SLOWER);
      } else {
        this.controller.moveCamera(update);
      }
      this.lastZoom = zoom;
    } catch (error) {
      Logger.warn(TAG, 'moveTo failed ' + JSON.stringify(error));
    }
  }

  /** 近 7 天变化图层：用 bbox 矩形近似，获得为绿、失去为红。 */
  drawChanges(list: ChangeItem[]): void {
    if (this.controller === null) {
      return;
    }
    this.shotChanges = list;
    if (this.shotMode) {
      return;
    }
    this.clearChanges();
    for (const item of list) {
      if (item.bbox.length !== 4) {
        continue;
      }
      const ring: number[][] = [
        [item.bbox[0], item.bbox[1]],
        [item.bbox[2], item.bbox[1]],
        [item.bbox[2], item.bbox[3]],
        [item.bbox[0], item.bbox[3]],
        [item.bbox[0], item.bbox[1]]
      ];
      const points: mapCommon.LatLng[] = [];
      for (const pair of ring) {
        const gcj = Coord.wgs84ToGcj02(pair[1], pair[0]);
        points.push({ latitude: gcj[0], longitude: gcj[1] });
      }
      const color = item.type === 'gained' ? ThemeService.tokens().ride : ThemeService.tokens().danger;
      const options: mapCommon.MapPolygonOptions = {
        points: points,
        clickable: false,
        fillColor: Palette.argb(color, 0.18),
        strokeColor: Palette.argb(color, 0.75),
        strokeWidth: vp2px(1.5),
        geodesic: false,
        jointType: mapCommon.JointType.DEFAULT,
        visible: true,
        zIndex: 5
      };
      this.controller.addPolygon(options).then((polygon: map.MapPolygon) => {
        this.changePolygons.push(polygon);
      }).catch((error: BusinessError) => {
        Logger.warn(TAG, 'add change polygon failed ' + JSON.stringify(error));
      });
    }
  }

  clearChanges(): void {
    for (const polygon of this.changePolygons) {
      try {
        polygon.remove();
      } catch (error) {
        Logger.warn(TAG, 'remove change polygon failed');
      }
    }
    this.changePolygons = [];
  }

  /** 地图 +/− 控件：保持相机中心，只改缩放。 */
  zoomBy(delta: number): void {
    if (this.controller === null) {
      return;
    }
    try {
      const camera = this.controller.getCameraPosition();
      const zoom = Math.max(3, Math.min(20, camera.zoom + delta));
      const position: mapCommon.CameraPosition = {
        target: camera.target,
        zoom: zoom
      };
      this.programmaticMoveUntilMs = Date.now() + 400;
      this.lastProgrammaticMoveMs = Date.now();
      this.controller.animateCamera(map.newCameraPosition(position), Motion22.BASE);
      this.lastZoom = zoom;
    } catch (error) {
      Logger.warn(TAG, 'zoomBy failed ' + JSON.stringify(error));
    }
  }

  /** 把几何框进屏幕。底部留白给信息板。 */
  fitGeometry(geometry: Geometry, bottomPaddingVp: number): void {
    const box = Geo.bboxOfGeometry(geometry);
    this.fitBox(box, bottomPaddingVp);
  }

  fitPoints(points: TrackPoint[], bottomPaddingVp: number): void {
    if (points.length === 0) {
      return;
    }
    let minLng = points[0].lng;
    let maxLng = points[0].lng;
    let minLat = points[0].lat;
    let maxLat = points[0].lat;
    for (const point of points) {
      minLng = Math.min(minLng, point.lng);
      maxLng = Math.max(maxLng, point.lng);
      minLat = Math.min(minLat, point.lat);
      maxLat = Math.max(maxLat, point.lat);
    }
    this.fitBox([minLng, minLat, maxLng, maxLat], bottomPaddingVp);
  }

  private fitBox(box: number[], bottomPaddingVp: number): void {
    if (this.controller === null || box.length !== 4) {
      return;
    }
    const swGcj = Coord.wgs84ToGcj02(box[1], box[0]);
    const neGcj = Coord.wgs84ToGcj02(box[3], box[2]);
    const bounds: mapCommon.LatLngBounds = {
      southwest: { latitude: swGcj[0], longitude: swGcj[1] },
      northeast: { latitude: neGcj[0], longitude: neGcj[1] }
    };
    try {
      this.programmaticMoveUntilMs = Date.now() + 800;
      this.lastProgrammaticMoveMs = Date.now();
      const update: map.CameraUpdate = map.newLatLngBounds(bounds, vp2px(bottomPaddingVp));
      this.controller.animateCamera(update, Motion22.SLOWER);
    } catch (error) {
      Logger.warn(TAG, 'fitBox failed ' + JSON.stringify(error));
    }
  }

  /** 重绘某层的领地。自己的用层色实心，他人的更淡；放大后自己的领地加“我”字标记。 */
  drawTerritories(list: Territory[], sport: Sport, ownUserId: string): void {
    Logger.info(TAG, 'draw territories count=' + list.length.toString() + ' sport=' + sport.toString() +
      ' shotMode=' + (this.shotMode ? 'true' : 'false') + ' zoom=' + this.lastZoom.toFixed(2) +
      ' view=' + this.widthPx.toString() + 'x' + this.heightPx.toString());
    if (this.controller === null) {
      Logger.warn(TAG, 'draw territories skipped: controller null');
      return;
    }
    this.shotTerritories = list;
    this.shotSport = sport;
    this.shotOwnUserId = ownUserId;
    if (this.shotMode) {
      return;
    }
    this.clearTerritories();
    const seq = ++this.renderSeq;
    let markersLeft = 50;
    const configuredLabels = AppStorage.get<number>('map.labelLimit');
    let labelsLeft = configuredLabels === undefined ? 12 : Math.max(6, Math.min(20, configuredLabels));
    const labelsEnabled = AppStorage.get<boolean>('settings.mapLabels') !== false;
    this.labelRects = [];
    const candidates: LabelCandidate[] = [];
    for (const territory of list) {
      // 服务端用户被删除时 owner 可能是 null；旧缓存也可能没有 owner 字段。
      // 这里必须容错，否则地图一渲染就闪退。
      const owner = territory.owner;
      const own = owner !== null && owner !== undefined && owner.id === ownUserId;
      if (territory.geometry === null || territory.geometry === undefined) {
        continue;
      }
      this.addTerritoryPolygons(territory.geometry, territory.id, sport, own, false, seq);
      const ring = MapBridge.outerRing(territory.geometry);
      if (ring.length > 2) {
        const center = Geo.centroidOfRing(ring);
        if (own && markersLeft > 0 && this.lastZoom >= 12) {
          this.addOwnMarker(center.latitude, center.longitude, seq);
          markersLeft--;
        }
        // UX 2.2：自己的命名领地优先；其余按缩放阈值进入候选，再做屏幕空间避让。
        if (labelsEnabled && (territory.name ?? '').length > 0 &&
          this.lastZoom >= (own ? 12 : 15)) {
          const candidate = new LabelCandidate();
          candidate.latitude = center.latitude;
          candidate.longitude = center.longitude;
          candidate.text = territory.name ?? '';
          candidate.own = own;
          candidates.push(candidate);
        }
      }
    }
    candidates.sort((a: LabelCandidate, b: LabelCandidate): number => {
      if (a.own !== b.own) {
        return a.own ? -1 : 1;
      }
      return a.text.length - b.text.length;
    });
    for (const candidate of candidates) {
      if (labelsLeft <= 0) {
        break;
      }
      if (this.reserveLabel(candidate.latitude, candidate.longitude, candidate.text)) {
        this.addNameMarker(candidate.latitude, candidate.longitude, candidate.text, candidate.own, seq);
        labelsLeft--;
      }
    }
  }

  /** 用地图投影做屏幕矩形避让；重叠或越界的标签不画。 */
  private reserveLabel(lat: number, lng: number, text: string): boolean {
    if (this.controller === null) {
      return false;
    }
    try {
      const gcj = Coord.wgs84ToGcj02(lat, lng);
      const point: mapCommon.MapPoint = this.controller.getProjection()
        .toScreenLocation({ latitude: gcj[0], longitude: gcj[1] });
      const width = Math.min(144, 16 + text.length * 14);
      const left = point.positionX - width / 2;
      const top = point.positionY - 28;
      const right = point.positionX + width / 2;
      const bottom = point.positionY - 2;
      if (left < 4 || right > this.widthPx - 4 || top < 4 || bottom > this.heightPx - 4) {
        return false;
      }
      for (const rect of this.labelRects) {
        if (left < rect[2] + 6 && right > rect[0] - 6 &&
          top < rect[3] + 6 && bottom > rect[1] - 6) {
          return false;
        }
      }
      this.labelRects.push([left, top, right, bottom]);
      return true;
    } catch (error) {
      Logger.warn(TAG, 'reserve label failed ' + JSON.stringify(error));
      return false;
    }
  }

  private static outerRing(geometry: Geometry): number[][] {
    for (const polygon of geometry.coordinates) {
      if (polygon.length > 0) {
        return polygon[0];
      }
    }
    return [];
  }

  private addOwnMarker(lat: number, lng: number, seq: number): void {
    if (this.controller === null) {
      return;
    }
    const gcj = Coord.wgs84ToGcj02(lat, lng);
    const options: mapCommon.MarkerOptions = {
      position: { latitude: gcj[0], longitude: gcj[1] },
      icon: 'map/me.png',
      anchorU: 0.5,
      anchorV: 0.5,
      clickable: false,
      visible: true
    };
    this.controller.addMarker(options).then((marker: map.Marker) => {
      if (seq !== this.renderSeq) {
        try {
          marker.remove();
        } catch (error) {
          Logger.warn(TAG, 'remove stale marker failed');
        }
        return;
      }
      this.ownMarkers.push(marker);
    }).catch((error: BusinessError) => {
      Logger.warn(TAG, 'add own marker failed ' + JSON.stringify(error));
    });
  }

  /** 画本次发放 / 待确认的几何。 */
  drawPreview(geometry: Geometry, sport: Sport, pending: boolean): void {
    if (this.controller === null || this.shotMode) {
      return;
    }
    this.clearPreview();
    this.addTerritoryPolygons(geometry, '__preview__', sport, true, pending, this.renderSeq);
  }

  clearPreview(): void {
    const kept: TerritoryOverlay[] = [];
    for (const overlay of this.territories) {
      if (overlay.territoryId === '__preview__') {
        if (overlay.polygon !== null) {
          try {
            overlay.polygon.remove();
          } catch (error) {
            Logger.warn(TAG, 'remove preview item failed');
          }
        }
      } else {
        kept.push(overlay);
      }
    }
    this.territories = kept;
  }

  private addNameMarker(lat: number, lng: number, name: string, own: boolean,
    seq: number): void {
    if (this.controller === null) {
      return;
    }
    const gcj = Coord.wgs84ToGcj02(lat, lng);
    const options: mapCommon.MarkerOptions = {
      position: { latitude: gcj[0], longitude: gcj[1] },
      showIcon: false,
      clickable: false,
      visible: true,
      annotations: [{
        content: name,
        color: own ? 0xFF17211B : 0xFF5E6A62,
        fontSize: 12,
        strokeColor: 0xFFFFFFFF,
        strokeWidth: 2
      }]
    };
    this.controller.addMarker(options).then((marker: map.Marker) => {
      if (seq !== this.renderSeq) {
        try {
          marker.remove();
        } catch (error) {
          Logger.warn(TAG, 'remove stale label failed');
        }
        return;
      }
      this.labelMarkers.push(marker);
    }).catch((error: BusinessError) => {
      Logger.warn(TAG, 'add name label failed ' + JSON.stringify(error));
    });
  }

  private addTerritoryPolygons(geometry: Geometry, territoryId: string, sport: Sport, own: boolean,
    pending: boolean, seq: number): void {
    if (this.controller === null) {
      return;
    }
    const fillAlpha = own ? (pending ? 0.10 : 0.32) : 0.16;
    const strokeAlpha = own ? 1.0 : 0.7;
    const widthVp = own ? 3 : 1.5;
    const pendingColor = ThemeService.tokens().accent;
    const fillColor = Palette.argb(pending ? pendingColor : ThemeService.tokens().layer(sport), fillAlpha);
    const strokeColor = Palette.argb(pending ? pendingColor : ThemeService.tokens().layer(sport), strokeAlpha);
    for (const polygonRings of geometry.coordinates) {
      if (polygonRings.length === 0) {
        continue;
      }
      const points: mapCommon.LatLng[] = [];
      for (const pair of polygonRings[0]) {
        const gcj = Coord.wgs84ToGcj02(pair[1], pair[0]);
        points.push({ latitude: gcj[0], longitude: gcj[1] });
      }
      if (points.length < 3) {
        continue;
      }
      const options: mapCommon.MapPolygonOptions = {
        points: points,
        clickable: true,
        fillColor: fillColor,
        strokeColor: strokeColor,
        strokeWidth: vp2px(widthVp),
        geodesic: false,
        jointType: mapCommon.JointType.DEFAULT,
        visible: true,
        zIndex: own ? 20 : 10
      };
      const record = new TerritoryOverlay();
      record.territoryId = territoryId;
      this.territories.push(record);
      this.controller.addPolygon(options).then((polygon: map.MapPolygon) => {
        if (seq !== this.renderSeq) {
          try {
            polygon.remove();
          } catch (error) {
            Logger.warn(TAG, 'remove stale polygon failed');
          }
          return;
        }
        record.polygon = polygon;
      }).catch((error: BusinessError) => {
        Logger.warn(TAG, 'addPolygon failed ' + JSON.stringify(error));
      });
    }
  }

  /**
   * 本次轨迹，按连续段分别画线，段与段不连；起点绿、终点红。
   * incremental=true 时只对变化的段调用 setPoints，避免每秒整条轨迹删除重建。
   * bridgeGaps=true 用于「回看已结束的记录」：暂停/丢星造成的分段连成一条线，
   * 否则一次停车就会在地图上留下一个断点。
   */
  drawTrack(points: TrackPoint[], sport: Sport, incremental: boolean = false,
    bridgeGaps: boolean = false): void {
    if (this.controller === null) {
      return;
    }
    this.updateTrackMarkers(points);
    if (points.length < 2) {
      this.clearTrackLines();
      return;
    }

    const grouped: Map<number, mapCommon.LatLng[]> = new Map<number, mapCommon.LatLng[]>();
    for (const point of points) {
      const key: number = bridgeGaps ? 0 : point.segment;
      let latLngs = grouped.get(key);
      if (latLngs === undefined) {
        latLngs = [];
        grouped.set(key, latLngs);
      }
      const gcj = Coord.wgs84ToGcj02(point.lat, point.lng);
      latLngs.push({ latitude: gcj[0], longitude: gcj[1] });
    }
    const segments: number[] = [];
    grouped.forEach((latLngs: mapCommon.LatLng[], segment: number) => {
      segments.push(segment);
    });

    if (!incremental || this.trackOverlays.length === 0) {
      this.clearTrackLines();
      for (const segment of segments) {
        const latLngs = grouped.get(segment);
        if (latLngs !== undefined && latLngs.length >= 2) {
          this.addTrackPolyline(segment, latLngs, sport);
        }
      }
      return;
    }

    for (const segment of segments) {
      const latLngs = grouped.get(segment);
      if (latLngs === undefined || latLngs.length < 2) {
        continue;
      }
      let overlay: TrackOverlay | null = null;
      for (const item of this.trackOverlays) {
        if (item.segment === segment) {
          overlay = item;
          break;
        }
      }
      if (overlay === null) {
        this.addTrackPolyline(segment, latLngs, sport);
        continue;
      }
      if (overlay.polyline === null) {
        overlay.pendingLatLngs = latLngs;
        overlay.pointCount = latLngs.length;
        continue;
      }
      if (overlay.pointCount !== latLngs.length) {
        try {
          overlay.polyline.setPoints(latLngs);
          overlay.pointCount = latLngs.length;
        } catch (error) {
          Logger.warn(TAG, 'polyline setPoints failed');
        }
      }
    }

    // 已经结束/被删除的分段不再保留线上。
    const kept: TrackOverlay[] = [];
    for (const overlay of this.trackOverlays) {
      if (segments.indexOf(overlay.segment) >= 0) {
        kept.push(overlay);
      } else {
        this.removeTrackOverlay(overlay);
      }
    }
    this.trackOverlays = kept;
  }

  private addTrackPolyline(segment: number, latLngs: mapCommon.LatLng[], sport: Sport): void {
    if (this.controller === null) {
      return;
    }
    const overlay = new TrackOverlay();
    overlay.segment = segment;
    overlay.pointCount = latLngs.length;
    overlay.pendingLatLngs = latLngs;
    this.trackOverlays.push(overlay);
    const epoch = this.trackSeq;
    const options: mapCommon.MapPolylineOptions = {
      points: latLngs,
      clickable: false,
      color: Palette.argb(ThemeService.tokens().layer(sport), 1.0),
      width: vp2px(4),
      geodesic: false,
      jointType: mapCommon.JointType.DEFAULT,
      visible: true,
      zIndex: 30
    };
    this.controller.addPolyline(options).then((polyline: map.MapPolyline) => {
      if (epoch !== this.trackSeq) {
        try {
          polyline.remove();
        } catch (error) {
          Logger.warn(TAG, 'remove stale polyline failed');
        }
        return;
      }
      overlay.polyline = polyline;
      const pending = overlay.pendingLatLngs;
      if (pending !== null) {
        try {
          polyline.setPoints(pending);
        } catch (error) {
          Logger.warn(TAG, 'apply pending polyline failed');
        }
        overlay.pendingLatLngs = null;
      }
    }).catch((error: BusinessError) => {
      Logger.warn(TAG, 'addPolyline failed ' + JSON.stringify(error));
    });
  }

  private removeTrackOverlay(overlay: TrackOverlay): void {
    if (overlay.polyline !== null) {
      try {
        overlay.polyline.remove();
      } catch (error) {
        Logger.warn(TAG, 'remove track failed');
      }
    }
    overlay.polyline = null;
    overlay.pendingLatLngs = null;
  }

  clearTrack(): void {
    this.clearTrackLines();
    this.clearTrackMarkers();
  }

  private clearTrackLines(): void {
    this.trackSeq++;
    for (const overlay of this.trackOverlays) {
      this.removeTrackOverlay(overlay);
    }
    this.trackOverlays = [];
  }

  /** 让终点标记跟随最新定位（运动中每 0.5 s 调用一次；轨迹线仍按 3 s 重绘）。 */
  moveTrackEnd(lat: number, lng: number): void {
    if (this.endMarker === null) {
      return;
    }
    const gcj = Coord.wgs84ToGcj02(lat, lng);
    const position: mapCommon.LatLng = { latitude: gcj[0], longitude: gcj[1] };
    try {
      this.endMarker.setPosition(position);
      this.endMarker.setRotation(this.endHeadingDeg);
    } catch (error) {
      Logger.warn(TAG, 'move end marker failed ' + JSON.stringify(error));
    }
  }

  private updateTrackMarkers(points: TrackPoint[]): void {
    if (points.length === 0) {
      this.clearTrackMarkers();
      return;
    }
    this.ensureTrackMarker(true, points[0]);
    if (points.length >= 2) {
      // 当前位置用方向标：朝向取最后一段的方位角，走起来就能看出往哪走。
      const previous = points[points.length - 2];
      const last = points[points.length - 1];
      if (Geo.distance(previous.lat, previous.lng, last.lat, last.lng) >= 2) {
        this.endHeadingDeg = Geo.bearing(previous.lat, previous.lng, last.lat, last.lng);
      }
      this.ensureTrackMarker(false, last);
    } else {
      this.removeEndMarker();
    }
  }

  private ensureTrackMarker(isStart: boolean, point: TrackPoint): void {
    if (this.controller === null) {
      return;
    }
    const gcj = Coord.wgs84ToGcj02(point.lat, point.lng);
    const position: mapCommon.LatLng = { latitude: gcj[0], longitude: gcj[1] };
    if (isStart) {
      if (this.startMarker !== null) {
        try {
          this.startMarker.setPosition(position);
        } catch (error) {
          Logger.warn(TAG, 'move start marker failed');
        }
        return;
      }
      if (this.startMarkerPending) {
        return;
      }
      this.startMarkerPending = true;
      this.addTrackMarker(position, 'map/start.png', true);
      return;
    }
    if (this.endMarker !== null) {
      try {
        this.endMarker.setPosition(position);
      } catch (error) {
        Logger.warn(TAG, 'move end marker failed');
      }
      return;
    }
    this.pendingEndLatLng = position;
    if (this.endMarkerPending) {
      return;
    }
    this.endMarkerPending = true;
    // 当前位置用方向标（箭头），不是终点图钉。
    this.addTrackMarker(position, 'map/heading.png', false);
  }

  private addTrackMarker(position: mapCommon.LatLng, icon: string, isStart: boolean): void {
    if (this.controller === null) {
      return;
    }
    const epoch = this.trackMarkerEpoch;
    const options: mapCommon.MarkerOptions = {
      position: position,
      icon: icon,
      anchorU: 0.5,
      // 终点是方向标，锚点取中心；起点仍是底部对齐。
      anchorV: isStart ? 1.0 : 0.5,
      rotation: isStart ? 0 : this.endHeadingDeg,
      clickable: false,
      visible: true,
      zIndex: 40
    };
    this.controller.addMarker(options).then((marker: map.Marker) => {
      if (epoch !== this.trackMarkerEpoch) {
        try {
          marker.remove();
        } catch (error) {
          Logger.warn(TAG, 'remove stale track marker failed');
        }
        return;
      }
      if (isStart) {
        this.startMarker = marker;
        this.startMarkerPending = false;
      } else {
        this.endMarker = marker;
        this.endMarkerPending = false;
        try {
          marker.setRotation(this.endHeadingDeg);
        } catch (error) {
          Logger.warn(TAG, 'apply end rotation failed');
        }
        if (this.pendingEndLatLng !== null) {
          try {
            marker.setPosition(this.pendingEndLatLng);
          } catch (error) {
            Logger.warn(TAG, 'apply pending end position failed');
          }
        }
      }
    }).catch((error: BusinessError) => {
      if (isStart) {
        this.startMarkerPending = false;
      } else {
        this.endMarkerPending = false;
      }
      Logger.warn(TAG, 'add track marker failed ' + JSON.stringify(error));
    });
  }

  private removeEndMarker(): void {
    if (this.endMarker !== null) {
      try {
        this.endMarker.remove();
      } catch (error) {
        Logger.warn(TAG, 'remove end marker failed');
      }
      this.endMarker = null;
    }
    this.endMarkerPending = false;
    this.pendingEndLatLng = null;
  }

  private clearTrackMarkers(): void {
    this.trackMarkerEpoch++;
    this.startMarkerPending = false;
    this.endMarkerPending = false;
    this.pendingEndLatLng = null;
    if (this.startMarker !== null) {
      try {
        this.startMarker.remove();
      } catch (error) {
        Logger.warn(TAG, 'remove start marker failed');
      }
      this.startMarker = null;
    }
    if (this.endMarker !== null) {
      try {
        this.endMarker.remove();
      } catch (error) {
        Logger.warn(TAG, 'remove end marker failed');
      }
      this.endMarker = null;
    }
  }

  private clearTerritories(): void {
    for (const overlay of this.territories) {
      if (overlay.polygon !== null) {
        try {
          overlay.polygon.remove();
        } catch (error) {
          Logger.warn(TAG, 'remove polygon failed');
        }
      }
    }
    this.territories = [];
    for (const marker of this.ownMarkers) {
      try {
        marker.remove();
      } catch (error) {
        Logger.warn(TAG, 'remove own marker failed');
      }
    }
    this.ownMarkers = [];
    for (const marker of this.labelMarkers) {
      try {
        marker.remove();
      } catch (error) {
        Logger.warn(TAG, 'remove label marker failed');
      }
    }
    this.labelMarkers = [];
  }

  /** 自己的位置标记（“我”）。不依赖系统蓝点，避免和领地混淆。 */
  showMe(lat: number, lng: number): void {
    if (this.controller === null || this.shotMode) {
      return;
    }
    const gcj = Coord.wgs84ToGcj02(lat, lng);
    const options: mapCommon.MarkerOptions = {
      position: { latitude: gcj[0], longitude: gcj[1] },
      icon: 'map/me.png',
      anchorU: 0.5,
      anchorV: 0.5,
      clickable: false,
      visible: true
    };
    this.controller.addMarker(options).then((marker: map.Marker) => {
      if (this.meMarker !== null) {
        try {
          this.meMarker.remove();
        } catch (error) {
          Logger.warn(TAG, 'remove old marker failed');
        }
      }
      this.meMarker = marker;
    }).catch((error: BusinessError) => {
      Logger.warn(TAG, 'addMarker failed ' + JSON.stringify(error));
    });
  }

  hideMe(): void {
    if (this.meMarker !== null) {
      try {
        this.meMarker.remove();
      } catch (error) {
        Logger.warn(TAG, 'remove marker failed');
      }
      this.meMarker = null;
    }
  }

  setMyLocationEnabled(enabled: boolean): void {
    if (this.controller === null) {
      return;
    }
    try {
      this.controller.setMyLocationEnabled(enabled);
      if (enabled) {
        // Map Kit 打开定位层时会顺带打开自带的定位按钮；页面已有自己的“定位”按钮。
        this.controller.setMyLocationControlsEnabled(false);
      }
    } catch (error) {
      Logger.warn(TAG, 'setMyLocationEnabled failed ' + JSON.stringify(error));
    }
  }

  clearAll(): void {
    this.clearTerritories();
    this.clearChanges();
    this.clearTrack();
    this.hideMe();
  }
}

/**
 * 地图画布。只负责地图与覆盖物，不放业务按钮。
 * 领地、轨迹、预览的绘制由页面通过 MapBridge 驱动。
 */
@Component
export struct MapCanvas {
  @Prop initialLat: number = AppConfig.DEFAULT_LAT;
  @Prop initialLng: number = AppConfig.DEFAULT_LNG;
  @Prop initialZoom: number = AppConfig.DEFAULT_ZOOM;
  @Prop myLocationEnabled: boolean = false;
  onReady: (bridge: MapBridge) => void = (bridge: MapBridge) => {
  };
  onCameraIdle: (bbox: number[], zoom: number) => void = (bbox: number[], zoom: number) => {
  };
  onTerritoryClick: (id: string) => void = (id: string) => {
  };
  onUserDrag: () => void = () => {
  };

  private bridge: MapBridge = new MapBridge();
  private mapOptions: mapCommon.MapOptions | null = null;
  private mapCallback: AsyncCallback<map.MapComponentController> | null = null;
  private viewWidth: number = 360;
  private viewHeight: number = 780;
  private appliedMyLocation: boolean = false;
  private readyTimer: number = -1;
  @State mapReady: boolean = false;
  @State mapFailed: boolean = false;
  @State mapVisible: boolean = true;

  aboutToAppear(): void {
    this.setupMap();
    this.armReadyTimer();
  }

  aboutToDisappear(): void {
    this.clearReadyTimer();
    this.bridge.clearAll();
  }

  private setupMap(): void {
    this.mapOptions = {
      position: {
        target: { latitude: this.initialLat, longitude: this.initialLng },
        zoom: this.initialZoom
      }
    };
    this.mapCallback = (err: BusinessError, controller: map.MapComponentController) => {
      if (err) {
        Logger.error(TAG, 'map init failed ' + JSON.stringify(err));
        this.mapReady = false;
        this.mapFailed = true;
        this.clearReadyTimer();
        return;
      }
      const eventManager = controller.getEventManager();
      this.bridge.bind(controller, eventManager, this.onTerritoryClick, this.onCameraIdle, this.onUserDrag);
      this.bridge.setViewportSize(this.viewWidth, this.viewHeight);
      if (this.myLocationEnabled) {
        this.bridge.setMyLocationEnabled(true);
        this.appliedMyLocation = true;
      }
      this.mapReady = true;
      this.mapFailed = false;
      this.clearReadyTimer();
      this.onReady(this.bridge);
    };
  }

  private armReadyTimer(): void {
    this.clearReadyTimer();
    this.readyTimer = setTimeout(() => {
      this.readyTimer = -1;
      if (!this.mapReady) {
        Logger.warn(TAG, 'map init timeout');
        this.mapFailed = true;
      }
    }, 8000);
  }

  private clearReadyTimer(): void {
    if (this.readyTimer >= 0) {
      clearTimeout(this.readyTimer);
      this.readyTimer = -1;
    }
  }

  private retryMap(): void {
    this.mapFailed = false;
    this.mapReady = false;
    this.appliedMyLocation = false;
    this.mapVisible = false;
    setTimeout(() => {
      this.setupMap();
      this.mapVisible = true;
      this.armReadyTimer();
    }, 100);
  }

  build() {
    Stack() {
      if (this.mapVisible && this.mapOptions !== null && this.mapCallback !== null) {
        MapComponent({ mapOptions: this.mapOptions, mapCallback: this.mapCallback })
          .width('100%')
          .height('100%')
      }
      if (ThemeService.isDark()) {
        Column()
          .width('100%')
          .height('100%')
          .backgroundColor('#66000000')
          .hitTestBehavior(HitTestMode.None)
      }
      if (this.mapFailed) {
        Column({ space: 12 }) {
          Text('地图没有加载出来')
            .fontSize(FontSize.BODY)
            .fontColor(ThemeService.tokens().text)
          Text('网络或定位服务暂时不可用，可以重试一次。')
            .fontSize(FontSize.SMALL)
            .fontColor(ThemeService.tokens().textSecondary)
            .textAlign(TextAlign.Center)
          Button('重新加载')
            .type(ButtonType.Normal)
            .fontSize(FontSize.BODY)
            .fontColor(ThemeService.tokens().text)
            .height(40)
            .borderRadius(20)
            .borderWidth(1)
            .borderColor(ThemeService.tokens().line)
            .backgroundColor(ThemeService.tokens().canvas)
            .onClick(() => {
              this.retryMap();
            })
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor(ThemeService.tokens().canvas)
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor(ThemeService.tokens().canvas)
    .onAreaChange((oldValue: Area, newValue: Area) => {
      this.viewWidth = Number.parseFloat(newValue.width.toString());
      this.viewHeight = Number.parseFloat(newValue.height.toString());
      this.bridge.setViewportSize(this.viewWidth, this.viewHeight);
      if (this.myLocationEnabled && !this.appliedMyLocation) {
        this.bridge.setMyLocationEnabled(true);
        this.appliedMyLocation = true;
      }
    })
  }
}
