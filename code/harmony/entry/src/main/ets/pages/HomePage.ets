import { MapPage } from './MapPage';
import { RecordsPage } from './RecordsPage';
import { MinePage } from './MinePage';
import { ThemeTokens } from '../common/Theme';
import { Layout22, Space22 } from '../common/DesignTokens';
import { ThemeService } from '../services/ThemeService';
import { AppIcon } from '../components/AppIcon';
import { AppText } from '../components/AppText';

/**
 * 登录后的三 Tab 主框架：地图 / 记录 / 我的。
 * 底部导航由这里提供，地图页的摘要卡与开始按钮都在导航栏上方。
 *
 * homeTabIndex 用 AppStorage 双向绑定：通知页、记录页可以把它设为 0
 * 让主框架切回地图（见 NotificationsPage / RecordsPage 的落点约定）。
 * 变量名不能叫 tabIndex：它会和 CustomComponent 的通用属性重名。
 */
@Component
export struct HomePage {
  @StorageLink('homeTabIndex') currentTab: number = 0;
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  aboutToAppear(): void {
    // 确保跨页面的落点 key 在 MapPage 建立 @StorageLink 之前已经存在。
    if (AppStorage.get<number>('homeTabIndex') === undefined) {
      AppStorage.setOrCreate<number>('homeTabIndex', 0);
    }
    if (AppStorage.get<string>('focusSport') === undefined) {
      AppStorage.setOrCreate<string>('focusSport', '');
    }
    // 每次登录后回到地图；通知页 / 记录页仍可通过 AppStorage 请求切 Tab。
    this.currentTab = 0;
  }

  @Builder
  tabBuilder(index: number, label: string, iconName: string) {
    Column({ space: Space22.XXS }) {
      AppIcon({
        name: iconName,
        iconSize: 22,
        color: this.currentTab === index ? ThemeService.tokens().text : ThemeService.tokens().textSecondary
      })
      AppText({
        text: label,
        role: 'caption',
        color: this.currentTab === index ? ThemeService.tokens().text : ThemeService.tokens().textSecondary
      })
    }
    .width('100%')
    .height(Layout22.BOTTOM_NAV_HEIGHT)
    .justifyContent(FlexAlign.Center)
    .backgroundColor(ThemeService.tokens().isGlass() ? ThemeService.tokens().glassRegular : ThemeService.tokens().surface)
    .border({ width: { top: 1 }, color: ThemeService.tokens().line })
  }

  build() {
    Column() {
      Text(this.themeId + (this.dark ? 'd' : 'l'))
        .width(0)
        .height(0)
        .visibility(Visibility.None)
      Tabs({ barPosition: BarPosition.End, index: this.currentTab }) {
        TabContent() {
          MapPage({ visible: this.currentTab === 0 })
        }
        .tabBar(this.tabBuilder(0, '地图', 'map'))

        TabContent() {
          RecordsPage({ visible: this.currentTab === 1 })
        }
        .tabBar(this.tabBuilder(1, '记录', 'records'))

        TabContent() {
          MinePage({ visible: this.currentTab === 2 })
        }
        .tabBar(this.tabBuilder(2, '我的', 'profile'))
      }
      .barHeight(Layout22.BOTTOM_NAV_HEIGHT)
      .barMode(BarMode.Fixed)
      .scrollable(false)
      .width('100%')
      .layoutWeight(1)
      .onChange((index: number) => {
        this.currentTab = index;
      })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(ThemeService.tokens().canvas)
  }
}
