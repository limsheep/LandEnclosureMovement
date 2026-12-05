import { Nav } from '../services/Nav';
import { ThemeService } from '../services/ThemeService';

/** 隐私说明的一条：分段标题 + 正文。 */
class PrivacySection {
  title: string = '';
  body: string = '';

  constructor(title: string, body: string) {
    this.title = title;
    this.body = body;
  }
}

/** UX 5.12 的五条，顺序与文案不改。 */
function privacySections(): PrivacySection[] {
  const list: PrivacySection[] = [];
  list.push(new PrivacySection('定位的用途',
    '定位用来记录轨迹、判断有没有闭合、把你放回地图中心。'));
  list.push(new PrivacySection('后台定位',
    '后台定位只在一次运动进行中使用。结束后停止连续任务。'));
  list.push(new PrivacySection('谁能看到什么',
    '别人能看到你已经结算的领地，看不到你正在走的轨迹，也看不到轨迹点。'));
  list.push(new PrivacySection('删除运动记录',
    '你可以删除运动记录。删除不会改地图上已经结算的领地。'));
  list.push(new PrivacySection('放弃与注销',
    '你可以放弃领地或注销账号。放弃和注销都会把范围变成无主。'));
  return list;
}

/** 隐私说明（UX 5.12 / FR-9）。静态页，不分段交互。 */
@Component
export struct PrivacyPage {
  private sections: PrivacySection[] = privacySections();

  @Builder
  titleBar() {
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
      Text('隐私说明')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .margin({ left: 4 })
      Blank()
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  sectionView(section: PrivacySection) {
    Column({ space: 8 }) {
      Text(section.title)
        .fontSize(16)
        .fontWeight(FontWeight.Medium)
        .fontColor(ThemeService.tokens().text)
      Text(section.body)
        .fontSize(13)
        .fontColor(ThemeService.tokens().textSecondary)
        .lineHeight(22)
        .width('100%')
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()

        Scroll() {
          Column({ space: 24 }) {
            ForEach(this.sections, (section: PrivacySection) => {
              this.sectionView(section)
            }, (section: PrivacySection) => section.title)

            Text('数据与领地规则以产品说明为准')
              .fontSize(12)
              .fontColor(ThemeService.tokens().textSecondary)
              .width('100%')
              .textAlign(TextAlign.Center)
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 8, bottom: 24 })
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
