import { image } from '@kit.ImageKit';

/** 从地图页带到战报页的一张地图截图：图片 + 领地外环在图片里的归一化坐标（0–1）。 */
export class BattleMapCapture {
  image: image.PixelMap | null = null;
  /** 领地外环在截图里的归一化坐标（0–1，左上原点），与 H5 的 points 契约一致。 */
  points: number[][] = [];
  /** 截图真实像素宽高，H5 用它们还原横纵比，避免 360×780 的竖图被拉扁。 */
  width: number = 0;
  height: number = 0;
  /** 预编码好的 H5 payload（JPEG dataUrl + points + width/height），同步桥直接回传。 */
  payload: string = '';
  stamp: number = 0;
}

/**
 * 进程内单槽位：地图页放，战报页取。
 * 地图截图只在本次「生成战报」里有意义，超过 10 分钟一律作废，避免用到旧视野。
 */
export class BattleMapStore {
  private static readonly MAX_AGE_MS: number = 10 * 60 * 1000;
  private static current: BattleMapCapture | null = null;

  static put(capture: BattleMapCapture | null): void {
    BattleMapStore.current = capture;
  }

  static read(): BattleMapCapture | null {
    const capture = BattleMapStore.current;
    if (capture === null || capture.image === null || capture.points.length < 3) {
      return null;
    }
    if (Date.now() - capture.stamp > BattleMapStore.MAX_AGE_MS) {
      return null;
    }
    return capture;
  }
}
