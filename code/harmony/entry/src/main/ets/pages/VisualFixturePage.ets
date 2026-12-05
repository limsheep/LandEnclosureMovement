import { AppStore } from '../services/AppStore';
import { Nav } from '../services/Nav';
import { ThemeService } from '../services/ThemeService';
import { TerritorySheet } from '../components/TerritorySheet';
import { LoginPage } from './LoginPage';
import { OnboardingPage } from './OnboardingPage';
import { SettlementPage } from './SettlementPage';
import { ThemeTokens } from '../common/Theme';
import { Sport, Territory, TerritoryLineageEvent, User } from '../common/Types';

/**
 * 视觉基线夹具页：只从校准台进入，用真实页面组件 + 样例数据渲染，
 * 不写账本、不触发业务动作。用于登录 / 开场 / 领地名片等无法在
 * 当前登录态直接到达的截图状态。
 */
@Component
export struct VisualFixturePage {
  @State fixture: string = '';
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;

  aboutToAppear(): void {
    this.fixture = Nav.params.fixture;
  }

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private demoTerritory(): Territory {
    const territory = new Territory();
    territory.id = 'visual-territory';
    territory.name = '荔红二路';
    territory.sport = Sport.Run;
    territory.areaM2 = 10800;
    territory.acquiredAt = '2026-11-28T09:30:00+08:00';
    territory.updatedAt = '2026-12-04T18:20:00+08:00';
    const me = AppStore.get().user;
    if (me !== null) {
      territory.owner = me;
    } else {
      const owner = new User();
      owner.id = 'visual-owner';
      owner.nickname = '制图师';
      owner.shortCode = 'DEMO01';
      territory.owner = owner;
    }
    const created = new TerritoryLineageEvent();
    created.type = 'created';
    created.at = '2026-11-28T09:30:00+08:00';
    const renamed = new TerritoryLineageEvent();
    renamed.type = 'renamed';
    renamed.from = '未命名';
    renamed.to = '荔红二路';
    renamed.at = '2026-12-01T20:10:00+08:00';
    const transferred = new TerritoryLineageEvent();
    transferred.type = 'transferred';
    transferred.at = '2026-12-04T18:20:00+08:00';
    territory.lineageEvents = [created, renamed, transferred];
    return territory;
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.TopStart }) {
        if (this.fixture === 'territory') {
          TerritorySheet({
            territory: this.demoTerritory(),
            onClose: () => {
            },
            onAbandon: (id: string) => {
            },
            onChronicle: (id: string) => {
            },
            onBattleReport: (id: string) => {
            }
          })
            .width('100%')
            .height('100%')
        } else if (this.fixture === 'login') {
          LoginPage()
        } else if (this.fixture === 'onboarding') {
          OnboardingPage()
        } else if (this.fixture === 'settlement') {
          SettlementPage({ preview: true })
            .width('100%')
            .height('100%')
        } else {
          Column() {
            Text('未知夹具')
              .fontColor(this.tokens().text)
          }
          .width('100%')
          .height('100%')
          .justifyContent(FlexAlign.Center)
        }

        // 不可见的返回热区，夹具截图不出现额外 chrome。
        Stack() {
        }
        .width(44)
        .height(44)
        .backgroundColor(Color.Transparent)
        .onClick(() => {
          Nav.pop();
        })
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.tokens().canvas)
    }
    .hideTitleBar(true)
  }
}
