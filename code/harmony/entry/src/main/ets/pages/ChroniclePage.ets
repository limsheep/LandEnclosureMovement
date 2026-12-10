import { Format } from '../common/Format';
import { FontSize, Palette, Space } from '../common/Theme';
import { Sport, Territory, TerritoryLineageEvent } from '../common/Types';
import { Nav } from '../services/Nav';
import { TerritoryService } from '../services/TerritoryService';
import { Logger } from '../utils/Logger';
import { BackButton } from '../components/BackButton';
import { ThemeService } from '../services/ThemeService';

const TAG: string = 'ChroniclePage';

/** FR-12：一块领地的公开编年史独立页。 */
@Component
export struct ChroniclePage {
  @State territory: Territory | null = null;
  @State loading: boolean = true;
  @State failed: boolean = false;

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
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  private eventTitle(event: TerritoryLineageEvent): string {
    if (event.type === 'created') {
      return '第一次落印';
    }
    if (event.type === 'transferred') {
      return '整块划转，换了主人';
    }
    if (event.type === 'absorbed') {
      return '并入了一块更早的领地';
    }
    if (event.type === 'renamed') {
      const from = event.from.length > 0 ? event.from : '未命名';
      return '改名：' + from + ' → ' + event.to;
    }
    return '领地发生变化';
  }

  private eventDetail(event: TerritoryLineageEvent): string {
    if (event.type === 'absorbed' && event.areaM2 > 0) {
      return '吸收面积 ' + Format.area(event.areaM2);
    }
    if (event.type === 'transferred' && event.areaM2 > 0) {
      return '划转面积 ' + Format.area(event.areaM2);
    }
    return '';
  }

  /** 编年史里的「谁」：创建者、划转前后的主人、改名 / 换徽记的人。 */
  private eventActor(event: TerritoryLineageEvent): string {
    // 旧接口/旧缓存可能不带昵称字段，统一按空串兜底，避免读 length 闪退。
    const nickname = event.nickname ?? '';
    if (event.type === 'transferred') {
      const from = (event.fromNickname ?? '').length > 0 ? (event.fromNickname ?? '') : '前主人';
      const to = (event.toNickname ?? '').length > 0 ? (event.toNickname ?? '') : '新主人';
      return from + ' → ' + to;
    }
    if (event.type === 'absorbed') {
      return nickname.length > 0 ? '原主人 ' + nickname : '';
    }
    if (nickname.length === 0) {
      return '';
    }
    if (event.type === 'created') {
      return '由 ' + nickname + ' 落印';
    }
    return '由 ' + nickname;
  }

  private eventMeta(event: TerritoryLineageEvent): string {
    const parts: string[] = [Format.chineseDate(event.at)];
    const detail = this.eventDetail(event);
    if (detail.length > 0) {
      parts.push(detail);
    }
    const actor = this.eventActor(event);
    if (actor.length > 0) {
      parts.push(actor);
    }
    return parts.join(' · ');
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      Text('编年史')
        .fontSize(FontSize.TITLE)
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
  header(territory: Territory) {
    Column({ space: 4 }) {
      Text(territory.name.length > 0 ? territory.name : '未命名领地')
        .fontSize(FontSize.HEADLINE)
        .fontWeight(FontWeight.Bold)
        .fontColor(ThemeService.tokens().text)
        .width('100%')
      Text(Format.area(territory.areaM2) + ' · 第 ' + territory.revision.toString() + ' 版')
        .fontSize(FontSize.CAPTION)
        .fontColor(ThemeService.tokens().textSecondary)
        .width('100%')
    }
    .alignItems(HorizontalAlign.Start)
    .width('100%')
    .padding({ left: 16, right: 16, top: 8, bottom: 12 })
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()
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
            Text('这块领地的编年史暂时打不开')
              .fontSize(FontSize.SMALL)
              .fontColor(ThemeService.tokens().text)
            Text('重新加载')
              .fontSize(FontSize.SMALL)
              .fontColor(ThemeService.tokens().text)
              .height(40)
              .padding({ left: 16, right: 16 })
              .borderRadius(20)
              .borderWidth(1)
              .borderColor(ThemeService.tokens().line)
              .onClick(() => {
                this.load();
              })
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else {
          Scroll() {
            Column() {
              this.header(this.territory)
              if (this.territory.lineageEvents.length === 0) {
                Text('还没有故事。下一次落印、改名或划转，会被记在这里。')
                  .fontSize(FontSize.CAPTION)
                  .fontColor(ThemeService.tokens().textSecondary)
                  .width('100%')
                  .padding(16)
              } else {
                ForEach(this.territory.lineageEvents.slice().reverse(),
                  (event: TerritoryLineageEvent) => {
                    Row({ space: 10 }) {
                      Column()
                        .width(8)
                        .height(8)
                        .borderRadius(4)
                        .backgroundColor(event.type === 'renamed' ? ThemeService.tokens().accent :
                          ThemeService.tokens().layer(Sport.Run))
                        .margin({ top: 5 })
                      Column({ space: 3 }) {
                        Text(this.eventTitle(event))
                          .fontSize(FontSize.SMALL)
                          .fontColor(ThemeService.tokens().text)
                          .width('100%')
                        Text(this.eventMeta(event))
                          .fontSize(FontSize.MICRO)
                          .fontColor(ThemeService.tokens().textSecondary)
                          .width('100%')
                      }
                      .alignItems(HorizontalAlign.Start)
                      .layoutWeight(1)
                    }
                    .width('100%')
                    .alignItems(VerticalAlign.Top)
                    .padding({ left: 16, right: 16, top: 10, bottom: 10 })
                  }, (event: TerritoryLineageEvent) => event.at + event.type)
              }
            }
            .width('100%')
            .padding({ bottom: 24 })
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
