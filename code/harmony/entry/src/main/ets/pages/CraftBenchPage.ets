import { window } from '@kit.ArkUI';
import { ThemeTokens } from '../common/Theme';
import { DrawCheck } from '../components/DrawCheck';
import { ElasticSwitch } from '../components/ElasticSwitch';
import { HamburgerButton } from '../components/HamburgerButton';
import { LiquidSlider } from '../components/LiquidSlider';
import { PrimaryButton } from '../components/PrimaryButton';
import { RollingNumber } from '../components/RollingNumber';
import { SkeletonList } from '../components/SkeletonList';
import { Nav, NavParams } from '../services/Nav';
import { BackButton } from '../components/BackButton';
import { ThemeService } from '../services/ThemeService';
import { TerritorySheet } from '../components/TerritorySheet';
import { AppStore } from '../services/AppStore';
import { Sport, Territory, TerritoryLineageEvent, User } from '../common/Types';

@Component
struct CraftCard {
  @Prop index: string = '';
  @Prop title: string = '';
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @Builder emptyContent() {
  }

  @BuilderParam content: () => void = this.emptyContent;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  build() {
    Column({ space: 8 }) {
      Row() {
        Text(this.index + '  ' + this.title)
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().text)
        Blank()
        Text('重放')
          .fontSize(11)
          .fontColor(this.tokens().textSecondary)
      }
      .width('100%')
      this.content()
    }
    .width('100%')
    .padding(12)
    .borderRadius(16)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .backgroundColor(this.tokens().surface)
  }
}

/** 内部质感校准台：12 项手感逐项重放；正式包不暴露入口。 */
@Component
export struct CraftBenchPage {
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @StorageLink('app.renderTier') renderTier: string = 'B';
  @State private switchOn: boolean = true;
  @State private checked: boolean = true;
  @State private sliderValue: number = 12;
  @State private numberValue: number = 8420;
  @State private menuOpen: boolean = false;
  @State private stackIndex: number = 0;
  @State private sheetExpanded: boolean = false;
  @State private flipAngle: number = 0;
  @State private likeScale: number = 1;
  @State private likeBurst: number = 0;
  @State private rippleProgress: number = 0;
  @State private rippleX: number = 80;
  @State private rippleY: number = 30;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  private async toggleDark(): Promise<void> {
    const dark = !this.dark;
    ThemeService.setPreviewDark(dark);
    try {
      const mainWindow = await window.getLastWindow(getContext(this));
      await mainWindow.setWindowSystemBarProperties({
        isStatusBarLightIcon: dark,
        isNavigationBarLightIcon: dark,
        statusBarContentColor: dark ? '#FFFFFF' : '#000000',
        navigationBarContentColor: dark ? '#FFFFFF' : '#000000'
      });
    } catch (error) {
      // 内部校准台在无窗口环境（如源码契约测试）下静默降级。
    }
  }

  @Builder
  header() {
    Row() {
      BackButton()
      Text('质感校准台')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.tokens().text)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .margin({ left: 4 })
      Blank()
      Row({ space: 4 }) {
        Text(this.dark ? '日' : '夜')
          .fontSize(11)
          .fontColor(this.tokens().textSecondary)
          .width(28)
          .height(24)
          .textAlign(TextAlign.Center)
          .borderRadius(12)
          .backgroundColor(this.tokens().surfaceSunken)
          .onClick(() => {
            this.toggleDark();
          })
        ForEach(['A', 'B', 'C'], (tier: string) => {
          Text(tier)
            .fontSize(11)
            .fontColor(this.renderTier === tier ? this.tokens().surfaceRaised : this.tokens().textSecondary)
            .width(24)
            .height(24)
            .textAlign(TextAlign.Center)
            .borderRadius(12)
            .backgroundColor(this.renderTier === tier ? this.tokens().text : this.tokens().surfaceSunken)
            .onClick(() => {
              ThemeService.setTier(tier);
            })
        }, (tier: string) => tier)
      }
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  pressDemo() {
    PrimaryButton({
      label: '按压回弹',
      fillColor: this.tokens().run,
      textColor: this.tokens().onRun,
      onTap: () => {
      }
    })
  }

  @Builder
  likeDemo() {
    Stack({ alignContent: Alignment.Center }) {
      ForEach([0, 1, 2, 3, 4, 5], (i: number) => {
        Circle()
          .width(4)
          .height(4)
          .fill(this.tokens().accent)
          .translate({
            x: Math.cos(i * Math.PI / 3) * 26 * this.likeBurst,
            y: Math.sin(i * Math.PI / 3) * 26 * this.likeBurst
          })
          .opacity(0.7 * (1 - this.likeBurst))
      }, (i: number) => i.toString())
      Text('♥')
        .fontSize(26)
        .fontColor(this.tokens().danger)
        .scale({ x: this.likeScale, y: this.likeScale })
        .onClick(() => {
          animateTo({ duration: 100, curve: Curve.EaseOut }, () => {
            this.likeScale = 0.9;
          });
          animateTo({ duration: 180, curve: Curve.EaseOut }, () => {
            this.likeScale = 1.06;
          });
          animateTo({ duration: 220, curve: Curve.EaseInOut }, () => {
            this.likeScale = 1;
            this.likeBurst = 1;
          });
        })
    }
    .width('100%')
    .height(52)
  }

  @Builder
  rippleDemo() {
    Stack({ alignContent: Alignment.TopStart }) {
      Circle()
        .width(80 * this.rippleProgress)
        .height(80 * this.rippleProgress)
        .fill(ThemeTokens.rgba(this.tokens().accent, 0.12))
        .position({ x: this.rippleX - 40 * this.rippleProgress, y: this.rippleY - 40 * this.rippleProgress })
      Text('点这里，波纹从手指处出现')
        .fontSize(12)
        .fontColor(this.tokens().textSecondary)
    }
    .width('100%')
    .height(64)
    .borderRadius(12)
    .backgroundColor(this.tokens().surfaceSunken)
    .clip(true)
    .onTouch((event: TouchEvent) => {
      if (event.type === TouchType.Down) {
        this.rippleX = event.touches[0].x;
        this.rippleY = event.touches[0].y;
        this.rippleProgress = 0;
        animateTo({ duration: 420, curve: Curve.EaseOut }, () => {
          this.rippleProgress = 1;
        });
      }
    })
  }

  @Builder
  flipDemo() {
    Stack({ alignContent: Alignment.Center }) {
      Column() {
        Text('正面')
          .fontSize(14)
          .fontColor(this.tokens().text)
        Text('轻点翻面')
          .fontSize(10)
          .fontColor(this.tokens().textSecondary)
      }
      .opacity(this.flipAngle < 90 ? 1 : 0)
      Column() {
        Text('背面文字不镜像')
          .fontSize(13)
          .fontColor(this.tokens().text)
        Text('阴影跟随')
          .fontSize(10)
          .fontColor(this.tokens().textSecondary)
      }
      .opacity(this.flipAngle >= 90 ? 1 : 0)
      .rotate({ y: 1, angle: 180 })
    }
    .width('100%')
    .height(80)
    .borderRadius(14)
    .backgroundColor(this.tokens().isGlass() ? this.tokens().glassRegular : this.tokens().surfaceRaised)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .shadow({ radius: 12, color: this.tokens().shadowColor, offsetX: 4, offsetY: 6 })
    .rotate({ y: 1, angle: this.flipAngle, perspective: 1200 })
    .onClick(() => {
      animateTo({ duration: 520, curve: Curve.EaseInOut }, () => {
        this.flipAngle = this.flipAngle >= 90 ? 0 : 180;
      });
    })
  }

  @Builder
  stackDemo() {
    Stack({ alignContent: Alignment.Bottom }) {
      ForEach([0, 1, 2], (i: number) => {
        Row() {
          Text('悬赏 ' + (i + 1).toString())
            .fontSize(14)
            .fontColor(this.tokens().text)
          Blank()
          Text(i === this.stackIndex ? '顶卡' : '露边')
            .fontSize(10)
            .fontColor(this.tokens().textSecondary)
        }
        .width('100%')
        .height(72)
        .padding({ left: 12, right: 12 })
        .borderRadius(14)
        .backgroundColor(this.tokens().surfaceRaised)
        .borderWidth(1)
        .borderColor(this.tokens().line)
        .translate({ y: i === this.stackIndex ? 0 : (i - this.stackIndex) * 8 })
        .scale({ x: i === this.stackIndex ? 1 : 0.96, y: i === this.stackIndex ? 1 : 0.96 })
        .zIndex(i === this.stackIndex ? 3 : 2 - i)
      }, (i: number) => i.toString())
    }
    .width('100%')
    .height(96)
    .onClick(() => {
      this.stackIndex = (this.stackIndex + 1) % 3;
    })
  }

  @Builder
  sheetDemo() {
    Column({ space: 8 }) {
      Row({ space: 8 }) {
        Text('半屏')
          .fontSize(12)
          .fontColor(this.tokens().text)
          .padding({ left: 10, right: 10 })
          .height(30)
          .borderRadius(15)
          .backgroundColor(this.tokens().surfaceSunken)
          .onClick(() => {
            this.sheetExpanded = false;
          })
        Text('展开')
          .fontSize(12)
          .fontColor(this.tokens().text)
          .padding({ left: 10, right: 10 })
          .height(30)
          .borderRadius(15)
          .backgroundColor(this.tokens().surfaceSunken)
          .onClick(() => {
            this.sheetExpanded = true;
          })
        Blank()
      }
      .width('100%')
      Column() {
        Row()
          .width(36)
          .height(4)
          .borderRadius(2)
          .backgroundColor(this.tokens().line)
        Text(this.sheetExpanded ? '全屏 88%' : '半屏 45%')
          .fontSize(14)
          .fontColor(this.tokens().text)
          .margin({ top: 8 })
      }
      .width('100%')
      .height(this.sheetExpanded ? 180 : 96)
      .borderRadius(24)
      .backgroundColor(this.tokens().surfaceRaised)
      .borderWidth(1)
      .borderColor(this.tokens().line)
      .justifyContent(FlexAlign.Center)
      .animation({ duration: 260, curve: Curve.EaseOut })
    }
    .width('100%')
  }

  private openFixture(fixture: string): void {
    const params = new NavParams();
    params.fixture = fixture;
    Nav.pushWithParams(Nav.VISUAL_FIXTURE, params);
  }

  private demoTerritory(): Territory {    const territory = new Territory();
    territory.id = 'craft-demo';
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
      owner.id = 'craft-owner';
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
      Column() {
        this.header()
        Scroll() {
          Column({ space: 10 }) {
            Text('主题：' + this.tokens().name + ' · 12 项逐项重放；失败项不得发布。')
              .fontSize(11)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
              .padding({ left: 16, right: 16 })

            Flex({ wrap: FlexWrap.Wrap }) {
              Button('领地夹具')
                .fontSize(12)
                .height(36)
                .margin({ right: 8, bottom: 8 })
                .backgroundColor(this.tokens().surfaceSunken)
                .fontColor(this.tokens().text)
                .onClick(() => this.openFixture('territory'))
              Button('登录夹具')
                .fontSize(12)
                .height(36)
                .margin({ right: 8, bottom: 8 })
                .backgroundColor(this.tokens().surfaceSunken)
                .fontColor(this.tokens().text)
                .onClick(() => this.openFixture('login'))
              Button('开场夹具')
                .fontSize(12)
                .height(36)
                .margin({ right: 8, bottom: 8 })
                .backgroundColor(this.tokens().surfaceSunken)
                .fontColor(this.tokens().text)
                .onClick(() => this.openFixture('onboarding'))
              Button('结算夹具')
                .fontSize(12)
                .height(36)
                .margin({ right: 8, bottom: 8 })
                .backgroundColor(this.tokens().surfaceSunken)
                .fontColor(this.tokens().text)
                .onClick(() => this.openFixture('settlement'))
            }
            .width('100%')
            .padding({ left: 16, right: 16 })

            CraftCard({ index: '01', title: '按压回弹' }) {
              this.pressDemo()
            }
            CraftCard({ index: '02', title: '弹性开关' }) {
              ElasticSwitch({
                isOn: this.switchOn,
                onChanged: (value: boolean) => {
                  this.switchOn = value;
                }
              })
            }
            CraftCard({ index: '03', title: '绘制勾选' }) {
              DrawCheck({ checked: this.checked, boxSize: 28 })
            }
            CraftCard({ index: '04', title: '跟手波纹' }) {
              this.rippleDemo()
            }
            CraftCard({ index: '05', title: '点赞级落印' }) {
              this.likeDemo()
            }
            CraftCard({ index: '06', title: '液态滑块' }) {
              LiquidSlider({
                value: this.sliderValue,
                min: 6,
                max: 20,
                onChanged: (value: number) => {
                  this.sliderValue = value;
                }
              })
            }
            CraftCard({ index: '07', title: '缓动数字' }) {
              Row({ space: 12 }) {
                RollingNumber({ value: this.numberValue, fontSize: 26, signed: true })
                PrimaryButton({
                  label: '+8420',
                  fillColor: this.tokens().accent,
                  textColor: this.tokens().surfaceRaised,
                  onTap: () => {
                    this.numberValue += 8420;
                  }
                })
              }
              .width('100%')
            }
            CraftCard({ index: '08', title: '等高骨架' }) {
              SkeletonList({ rows: 2, rowHeight: 56 })
            }
            CraftCard({ index: '09', title: '3D 翻面' }) {
              this.flipDemo()
            }
            CraftCard({ index: '10', title: '汉堡变形' }) {
              Row({ space: 12 }) {
                HamburgerButton({
                  open: this.menuOpen,
                  onToggle: () => {
                    this.menuOpen = !this.menuOpen;
                  }
                })
                Text(this.menuOpen ? '托盘已展开' : '三条线')
                  .fontSize(13)
                  .fontColor(this.tokens().textSecondary)
              }
              .width('100%')
            }
            CraftCard({ index: '11', title: '堆叠卡片' }) {
              this.stackDemo()
            }
            CraftCard({ index: '12', title: '分段抽屉' }) {
              this.sheetDemo()
            }
            Column({ space: 8 }) {
              Row() {
                Text('P0 预览  领地名片')
                  .fontSize(13)
                  .fontWeight(FontWeight.Medium)
                  .fontColor(this.tokens().text)
                Blank()
                Text('静态数据')
                  .fontSize(11)
                  .fontColor(this.tokens().textSecondary)
              }
              .width('100%')
              Column() {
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
              }
              .width('100%')
              .height(620)
              .clip(true)
              .borderRadius(24)
              .borderWidth(1)
              .borderColor(this.tokens().line)
            }
            .width('100%')
            .padding(12)
            .borderRadius(16)
            .borderWidth(1)
            .borderColor(this.tokens().line)
            .backgroundColor(this.tokens().surface)
            Text('内部页面：不采集用户数据；正式包不可达。')
              .fontSize(10)
              .fontColor(this.tokens().textTertiary)
              .width('100%')
              .padding({ left: 16, bottom: 24 })
          }
          .padding({ top: 4 })
          .width('100%')
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(this.tokens().canvas)
  }
}
