import { Icon22 } from '../common/DesignTokens';
import { ThemeService } from '../services/ThemeService';

/**
 * 2.2 线性图标：统一 24 网格、1.75 描边、圆头圆角。
 * 只允许用这里的名字，页面不得再用 '‹'、'≡'、'◉' 等字符当图标。
 */
@Component
export struct AppIcon {
  @Prop name: string = 'back';
  @Prop color: string = '';
  @Prop iconSize: number = Icon22.GRID;
  @Prop strokeWidth: number = Icon22.STROKE;

  private path(): string {
    if (this.name === 'back') {
      return 'M 15 5 L 8 12 L 15 19';
    }
    if (this.name === 'menu') {
      return 'M 4 7 H 20 M 4 12 H 20 M 4 17 H 20';
    }
    if (this.name === 'close') {
      return 'M 6 6 L 18 18 M 18 6 L 6 18';
    }
    if (this.name === 'chevronRight') {
      return 'M 9 5 L 16 12 L 9 19';
    }
    if (this.name === 'locate') {
      return 'M 12 3 V 7 M 12 17 V 21 M 3 12 H 7 M 17 12 H 21 ' +
        'M 12 8 A 4 4 0 1 0 12 16 A 4 4 0 1 0 12 8';
    }
    if (this.name === 'map') {
      return 'M 3 6 L 9 4 L 15 6 L 21 4 V 18 L 15 20 L 9 18 L 3 20 Z ' +
        'M 9 4 V 18 M 15 6 V 20';
    }
    if (this.name === 'records') {
      return 'M 5 6 H 19 M 5 12 H 19 M 5 18 H 19';
    }
    if (this.name === 'profile') {
      return 'M 12 4 A 4 4 0 1 1 12 12 A 4 4 0 1 1 12 4 ' +
        'M 4 21 C 5 16 8 14 12 14 C 16 14 19 16 20 21';
    }
    if (this.name === 'bell') {
      return 'M 6 17 H 18 L 16 14 V 10 A 4 4 0 0 0 8 10 V 14 Z ' +
        'M 10 20 A 2 2 0 0 0 14 20';
    }
    if (this.name === 'settings') {
      return 'M 12 8 A 4 4 0 1 0 12 16 A 4 4 0 1 0 12 8 ' +
        'M 12 2 V 5 M 12 19 V 22 M 2 12 H 5 M 19 12 H 22 ' +
        'M 5 5 L 7 7 M 17 17 L 19 19 M 19 5 L 17 7 M 7 17 L 5 19';
    }
    if (this.name === 'trophy') {
      return 'M 8 4 H 16 V 11 A 4 4 0 0 1 8 11 Z ' +
        'M 8 8 H 5 V 10 A 3 3 0 0 0 8 13 M 16 8 H 19 V 10 A 3 3 0 0 1 16 13 ' +
        'M 12 15 V 19 M 8 21 H 16';
    }
    if (this.name === 'check') {
      return 'M 5 12 L 10 17 L 19 7';
    }
    if (this.name === 'plus') {
      return 'M 12 5 V 19 M 5 12 H 19';
    }
    if (this.name === 'search') {
      return 'M 11 4 A 7 7 0 1 0 11 18 A 7 7 0 1 0 11 4 M 16 16 L 21 21';
    }
    if (this.name === 'share') {
      return 'M 12 16 V 4 M 8 8 L 12 4 L 16 8 M 5 14 V 20 H 19 V 14';
    }
    if (this.name === 'more') {
      return 'M 6 12 A 1 1 0 1 0 6 12.01 M 12 12 A 1 1 0 1 0 12 12.01 ' +
        'M 18 12 A 1 1 0 1 0 18 12.01';
    }
    return 'M 4 12 H 20';
  }

  private label(): string {
    if (this.name === 'back') {
      return '返回';
    }
    if (this.name === 'menu') {
      return '菜单';
    }
    if (this.name === 'close') {
      return '关闭';
    }
    if (this.name === 'locate') {
      return '定位';
    }
    if (this.name === 'map') {
      return '地图';
    }
    if (this.name === 'records') {
      return '记录';
    }
    if (this.name === 'profile') {
      return '我的';
    }
    if (this.name === 'bell') {
      return '通知';
    }
    if (this.name === 'settings') {
      return '设置';
    }
    if (this.name === 'trophy') {
      return '赛季';
    }
    if (this.name === 'check') {
      return '完成';
    }
    if (this.name === 'plus') {
      return '添加';
    }
    if (this.name === 'search') {
      return '搜索';
    }
    if (this.name === 'share') {
      return '分享';
    }
    return '更多';
  }

  private parts(): string[] {
    const raw: string[] = this.path().split(' M ');
    const out: string[] = [];
    for (let i = 0; i < raw.length; i++) {
      out.push(i === 0 ? raw[i] : 'M ' + raw[i]);
    }
    return out;
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      // Path.commands 的单位是 px，布局单位是 vp：先按 px 布局，再按屏幕密度放大。
      Shape() {
        ForEach(this.parts(), (command: string) => {
          Path()
            .commands(command)
            .stroke(this.color.length > 0 ? this.color : ThemeService.tokens().text)
            .strokeWidth(this.strokeWidth / vp2px(1))
            .strokeLineCap(LineCapStyle.Round)
            .strokeLineJoin(LineJoinStyle.Round)
            .fill(Color.Transparent)
            .fillOpacity(0)
        }, (command: string) => command)
      }
      .fill(Color.Transparent)
      .fillOpacity(0)
      .width(this.iconSize / vp2px(1))
      .height(this.iconSize / vp2px(1))
      .scale({ x: vp2px(1), y: vp2px(1) })
    }
    .width(this.iconSize)
    .height(this.iconSize)
    .accessibilityText(this.label())
  }
}
