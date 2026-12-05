import deviceInfo from '@ohos.deviceInfo';

/**
 * 设备性能档位。2.1 PRD 的 A/B/C 三档：
 * - A：可开满玻璃/粒子/3D；
 * - B：默认，保留玻璃但减少模糊与粒子；
 * - C：实体表面、关闭模糊/粒子/3D。
 *
 * performanceClass 是 API 19 起的能力等级；旧设备没有该字段时
 * 按 B 档处理，避免把低端机误判成 A 档。
 */
export class DeviceProfile {
  static detectTier(): string {
    try {
      const level: number = deviceInfo.performanceClass as number;
      if (level === 2) {
        return 'C';
      }
      if (level === 1) {
        return 'B';
      }
      if (level === 0) {
        return 'A';
      }
      return 'B';
    } catch (error) {
      return 'B';
    }
  }
}
