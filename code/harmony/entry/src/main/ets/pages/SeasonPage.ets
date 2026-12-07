import { Format } from '../common/Format';
import { FontSize, Palette, Space, ThemeTokens } from '../common/Theme';
import { Sport } from '../common/Types';
import { BountyItem, BountyResponse, SeasonEntry, SeasonLeaderboard, SeasonSummary } from '../services/ApiModels';
import { ApiClient } from '../services/ApiClient';
import { Nav } from '../services/Nav';
import { BackButton } from '../components/BackButton';
import { AppText } from '../components/AppText';
import { AppIcon } from '../components/AppIcon';
import { ThemeService } from '../services/ThemeService';
import { Logger } from '../utils/Logger';

const TAG: string = 'SeasonPage';

/** FR-13：按运动层切换的赛季页与赛季榜。 */
@Component
export struct SeasonPage {
  @State sport: Sport = Sport.Run;
  @State summary: SeasonSummary = new SeasonSummary();
  @State board: SeasonLeaderboard = new SeasonLeaderboard();
  @State bounties: BountyResponse = new BountyResponse();
  @State scope: string = 'city';
  @State loading: boolean = true;
  @State failed: boolean = false;
  @StorageLink('appearance.theme') themeId: string = 'liquid_glass';
  @StorageLink('app.dark') dark: boolean = false;
  @State bountyIndex: number = 0;
  @State bountyDragX: number = 0;

  private tokens(): ThemeTokens {
    const t = ThemeService.tokens();
    t.id = this.themeId;
    t.dark = this.dark;
    return t;
  }

  aboutToAppear(): void {
    this.load();
  }

  private load(): void {
    const run = async (): Promise<void> => {
      this.loading = true;
      this.failed = false;
      try {
        this.summary = await ApiClient.get().season(this.sport);
        this.board = await ApiClient.get().seasonLeaderboard(this.sport, this.scope);
        this.bounties = await ApiClient.get().bounties(this.sport);
      } catch (error) {
        Logger.warn(TAG, 'load failed ' + JSON.stringify(error));
        this.failed = true;
      } finally {
        this.loading = false;
      }
    };
    run();
  }

  private changeSport(sport: Sport): void {
    this.sport = sport;
    this.load();
  }

  private changeScope(scope: string): void {
    this.scope = scope;
    const run = async (): Promise<void> => {
      try {
        this.board = await ApiClient.get().seasonLeaderboard(this.sport, scope);
      } catch (error) {
        Logger.warn(TAG, 'board failed');
      }
    };
    run();
  }

  private nextMilestone(): number {
    for (const value of this.summary.milestones) {
      if (this.summary.points < value) {
        return value;
      }
    }
    return this.summary.milestones.length > 0
      ? this.summary.milestones[this.summary.milestones.length - 1] : 0;
  }

  private remainingLabel(): string {
    const end = Date.parse(this.summary.endAt);
    if (!Number.isFinite(end)) {
      return '';
    }
    const hours = Math.max(0, Math.ceil((end - Date.now()) / (60 * 60 * 1000)));
    if (hours >= 24) {
      return Math.floor(hours / 24).toString() + ' 天 ' + (hours % 24).toString() + ' 小时';
    }
    return hours.toString() + ' 小时';
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      AppText({ text: '赛季', role: 'h2', color: this.tokens().text })
        .margin({ left: 4 })
      Blank()
      Text('第 ' + this.summary.weekId)
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().textSecondary)
        .maxLines(1)
        .margin({ left: 8 })
    }
    .width('100%')
    .constraintSize({ minHeight: 52 })
    .padding({ left: 8, right: 16, top: 4, bottom: 4 })
  }

  @Builder
  scoreCard() {
    Column({ space: 6 }) {
      Row() {
        Text('本赛季')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
        Blank()
        Text('剩余 ' + this.remainingLabel())
          .fontSize(FontSize.MICRO)
          .fontColor(this.tokens().textSecondary)
      }
      .width('100%')
      Text(this.summary.points.toString())
        .fontSize(FontSize.HERO)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.tokens().layer(this.sport))
        .width('100%')
      Row() {
        Text('下一里程碑 ' + this.nextMilestone().toString())
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
        Blank()
        Text(this.summary.cityRank !== null
          ? '本城第 ' + this.summary.cityRank.toString()
          : '本城未上榜')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
      }
      .width('100%')
      Progress({
        value: Math.min(100, this.nextMilestone() <= 0 ? 0 :
          this.summary.points / this.nextMilestone() * 100),
        total: 100,
        type: ProgressType.Linear
      })
        .width('100%')
        .height(6)
        .color(this.tokens().layer(this.sport))
        .backgroundColor(this.tokens().line)
      Text('每日悬赏已完成 ' + this.completedBounties().toString() + ' / 3')
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
    }
    .width('100%')
    .padding(14)
    .borderRadius(14)
    .backgroundColor(this.tokens().overlay)
  }

  private completedBounties(): number {
    let count = 0;
    for (const bounty of this.bounties.bounties) {
      if (bounty.completed) {
        count += 1;
      }
    }
    return count;
  }

  private rewardClaimed(threshold: number): boolean {
    return this.summary.claimedRewards.includes(threshold);
  }

  private claimReward(threshold: number): void {
    const run = async (): Promise<void> => {
      try {
        await ApiClient.get().claimSeasonReward(this.sport, threshold);
        this.summary = await ApiClient.get().season(this.sport);
      } catch (error) {
        Logger.warn(TAG, 'claim reward failed');
      }
    };
    run();
  }

  @Builder
  rewardRow(threshold: number) {
    Row() {
      Text(threshold.toString() + ' 分')
        .fontSize(FontSize.CAPTION)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.tokens().text)
      Text('装饰奖励')
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().textSecondary)
        .margin({ left: 8 })
      Blank()
      if (this.rewardClaimed(threshold)) {
        Text('已领取')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
      } else if (this.summary.points >= threshold) {
        Text('领取')
          .fontSize(FontSize.CAPTION)
          .fontColor(ThemeService.tokens().onLayer(this.sport))
          .constraintSize({ minHeight: 28 })
          .padding({ left: 12, right: 12, top: 4, bottom: 4 })
          .borderRadius(14)
          .backgroundColor(this.tokens().layer(this.sport))
          .onClick(() => {
            this.claimReward(threshold);
          })
      } else {
        Text('还差 ' + (threshold - this.summary.points).toString() + ' 分')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
      }
    }
    .width('100%')
    .constraintSize({ minHeight: 44 })
    .padding({ left: 12, right: 12, top: 6, bottom: 6 })
    .backgroundColor(this.tokens().surface)
  }

  private relativeBounty(index: number): number {
    const total = this.bounties.bounties.length;
    if (total <= 0) {
      return 0;
    }
    return (index - this.bountyIndex + total) % total;
  }

  @Builder
  bountyStackCard(bounty: BountyItem, index: number) {
    Stack({ alignContent: Alignment.TopStart }) {
      Column({ space: 6 }) {
        Row() {
          Text(bounty.title)
            .fontSize(FontSize.BODY)
            .fontWeight(FontWeight.Medium)
            .fontColor(this.tokens().text)
            .maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .layoutWeight(1)
          Text(bounty.completed ? '已领取' : '+' + bounty.points.toString() + ' 分')
            .fontSize(FontSize.CAPTION)
            .fontColor(bounty.completed ? ThemeService.tokens().accent : this.tokens().accentText)
        }
        .width('100%')
        Text(bounty.description)
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
          .maxLines(2)
        Progress({
          value: Math.min(100, bounty.target <= 0 ? 0 : bounty.progress / bounty.target * 100),
          total: 100,
          type: ProgressType.Linear
        })
          .width('100%')
          .height(5)
          .color(bounty.completed ? ThemeService.tokens().accent : this.tokens().layer(this.sport))
          .backgroundColor(this.tokens().line)
        Row() {
          Text(Math.min(bounty.progress, bounty.target).toString() + ' / ' +
            bounty.target.toString())
            .fontSize(FontSize.MICRO)
            .fontColor(this.tokens().textSecondary)
          Blank()
          Text(this.relativeBounty(index) === 0 ? '左右滑动' : '')
            .fontSize(FontSize.MICRO)
            .fontColor(this.tokens().textTertiary)
        }
        .width('100%')
      }
      .width('100%')
      .padding(14)
      .alignItems(HorizontalAlign.Start)
      .opacity(this.relativeBounty(index) === 0 ? 1 : 0)
    }
    .width('100%')
    .constraintSize({ minHeight: 150 })
    .borderRadius(20)
    .backgroundColor(this.tokens().surfaceRaised)
    .borderWidth(1)
    .borderColor(this.tokens().line)
    .shadow({
      radius: this.relativeBounty(index) === 0 ? 16 : 8,
      color: this.tokens().shadowColor,
      offsetX: 0,
      offsetY: this.relativeBounty(index) === 0 ? 8 : 3
    })
    .translate({ x: this.relativeBounty(index) === 0 ? this.bountyDragX : 0, y: this.relativeBounty(index) * 8 })
    .scale({ x: 1 - this.relativeBounty(index) * 0.04, y: 1 - this.relativeBounty(index) * 0.04 })
    .zIndex(10 - this.relativeBounty(index))
    .onClick(() => {
      if (this.relativeBounty(index) === 0 && this.bounties.bounties.length > 1) {
        this.bountyIndex = (this.bountyIndex + 1) % this.bounties.bounties.length;
      }
    })
    .gesture(
      PanGesture({ fingers: 1, direction: PanDirection.Horizontal, distance: 6 })
        .onActionUpdate((event: GestureEvent) => {
          if (this.relativeBounty(index) === 0) {
            this.bountyDragX = event.offsetX;
          }
        })
        .onActionEnd(() => {
          if (this.relativeBounty(index) !== 0) {
            return;
          }
          if (Math.abs(this.bountyDragX) > 80 && this.bounties.bounties.length > 1) {
            this.bountyIndex = (this.bountyIndex + 1) % this.bounties.bounties.length;
          }
          animateTo({ duration: 280, curve: Curve.EaseOut }, () => {
            this.bountyDragX = 0;
          });
        })
    )
    .parallelGesture(
      SwipeGesture({ fingers: 1, direction: SwipeDirection.Horizontal, speed: 100 })
        .onAction(() => {
          if (this.relativeBounty(index) === 0 && this.bounties.bounties.length > 1) {
            this.bountyIndex = (this.bountyIndex + 1) % this.bounties.bounties.length;
          }
        })
    )
  }

  @Builder
  bountyStack() {
    Column({ space: 8 }) {
      if (this.bounties.bounties.length === 0) {
        Text('今天还没有悬赏')
          .fontSize(FontSize.CAPTION)
          .fontColor(this.tokens().textSecondary)
          .width('100%')
          .padding(20)
          .textAlign(TextAlign.Center)
      } else {
        Stack({ alignContent: Alignment.Top }) {
          ForEach(this.bounties.bounties, (bounty: BountyItem, index: number) => {
            if (this.relativeBounty(index) <= 2) {
              this.bountyStackCard(bounty, index)
            }
          }, (bounty: BountyItem) => bounty.id)
        }
        .width('100%')
        .constraintSize({ minHeight: 190 })
        .onClick(() => {
          if (this.bounties.bounties.length > 1) {
            this.bountyIndex = (this.bountyIndex + 1) % this.bounties.bounties.length;
          }
        })
        .parallelGesture(
          SwipeGesture({ fingers: 1, direction: SwipeDirection.Horizontal, speed: 80 })
            .onAction(() => {
              if (this.bounties.bounties.length > 1) {
                this.bountyIndex = (this.bountyIndex + 1) % this.bounties.bounties.length;
              }
            })
        )
        Row() {
          Text((this.bountyIndex + 1).toString() + ' / ' + this.bounties.bounties.length.toString())
            .fontSize(FontSize.MICRO)
            .fontColor(this.tokens().textSecondary)
          Blank()
          Row({ space: 2 }) {
            AppText({ text: '下一张', role: 'micro', color: this.tokens().text })
            AppIcon({ name: 'chevronRight', iconSize: 12, color: this.tokens().text })
          }
          .constraintSize({ minHeight: 44 })
          .accessibilityText('下一张')
          .onClick(() => {
            this.bountyIndex = (this.bountyIndex + 1) % this.bounties.bounties.length;
          })
        }
        .width('100%')
      }
    }
    .width('100%')
  }

  @Builder
  bountyCard(bounty: BountyItem) {
    Column({ space: 5 }) {
      Row() {
        Text(bounty.title)
          .fontSize(FontSize.CAPTION)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().text)
        Blank()
        Text(bounty.completed ? '已领取' : '+' + bounty.points.toString() + ' 分')
          .fontSize(FontSize.MICRO)
          .fontColor(bounty.completed ? ThemeService.tokens().accent : this.tokens().textSecondary)
      }
      .width('100%')
      Text(bounty.description)
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
      Progress({
        value: Math.min(100, bounty.target <= 0 ? 0 : bounty.progress / bounty.target * 100),
        total: 100,
        type: ProgressType.Linear
      })
        .width('100%')
        .height(5)
        .color(bounty.completed ? ThemeService.tokens().accent : this.tokens().layer(this.sport))
        .backgroundColor(this.tokens().line)
      Text(Math.min(bounty.progress, bounty.target).toString() + ' / ' +
        bounty.target.toString())
        .fontSize(FontSize.MICRO)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
        .textAlign(TextAlign.End)
    }
    .width('100%')
    .padding(12)
    .borderRadius(12)
    .backgroundColor(this.tokens().overlay)
  }

  @Builder
  boardRow(entry: SeasonEntry, mine: boolean) {
    Row({ space: 10 }) {
      Text(entry.rank.toString())
        .fontSize(FontSize.CAPTION)
        .fontColor(entry.rank <= 3 ? ThemeService.tokens().accent : this.tokens().textSecondary)
        .width(24)
      Text(entry.user.nickname)
        .fontSize(FontSize.SMALL)
        .fontColor(this.tokens().text)
        .layoutWeight(1)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      Text(entry.points.toString() + ' 分')
        .fontSize(FontSize.CAPTION)
        .fontWeight(mine ? FontWeight.Medium : FontWeight.Regular)
        .fontColor(mine ? this.tokens().layer(this.sport) : this.tokens().text)
    }
    .width('100%')
    .constraintSize({ minHeight: 44 })
    .padding({ left: 14, right: 14, top: 6, bottom: 6 })
    .backgroundColor(mine ? this.tokens().line : this.tokens().surface)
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
              .color(this.tokens().textSecondary)
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.failed) {
          Column({ space: 12 }) {
            Text('赛季暂时打不开')
              .fontSize(FontSize.SMALL)
              .fontColor(this.tokens().text)
            Text('重新加载')
              .fontSize(FontSize.SMALL)
              .fontColor(this.tokens().text)
              .constraintSize({ minHeight: 40 })
              .padding({ left: 16, right: 16, top: 6, bottom: 6 })
              .borderRadius(20)
              .borderWidth(1)
              .borderColor(this.tokens().line)
              .onClick(() => {
                this.load();
              })
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else {
          Scroll() {
            Column({ space: 12 }) {
              Row() {
                ForEach([Sport.Run, Sport.Ride, Sport.Walk], (sport: Sport) => {
                  Text(Format.sportName(sport))
                    .fontSize(FontSize.CAPTION)
                    .fontColor(this.sport === sport ? this.tokens().onLayer(sport) : this.tokens().text)
                    .constraintSize({ minHeight: 32 })
                    .padding({ top: 4, bottom: 4 })
                    .layoutWeight(1)
                    .textAlign(TextAlign.Center)
                    .borderRadius(16)
                    .backgroundColor(this.sport === sport ? this.tokens().layer(sport) : this.tokens().overlay)
                    .onClick(() => {
                      this.changeSport(sport);
                    })
                }, (sport: Sport) => sport)
              }
              .width('100%')
              .padding({ left: 16, right: 16 })

              Column({ space: 12 }) {
                this.scoreCard()

                Text('每日悬赏')
                  .fontSize(FontSize.CAPTION)
                  .fontColor(this.tokens().textSecondary)
                  .width('100%')
                this.bountyStack()

                Text('赛季奖励')
                  .fontSize(FontSize.CAPTION)
                  .fontColor(this.tokens().textSecondary)
                  .width('100%')
                Column() {
                  ForEach(this.summary.milestones, (threshold: number) => {
                    this.rewardRow(threshold)
                    Divider().color(this.tokens().line).strokeWidth(1)
                  }, (threshold: number) => threshold.toString())
                }
                .width('100%')
                .borderRadius(12)
                .backgroundColor(this.tokens().surface)

                Row({ space: 8 }) {
                  Text('本城')
                    .fontSize(FontSize.CAPTION)
                    .fontColor(this.scope === 'city' ? this.tokens().canvas : this.tokens().text)
                    .constraintSize({ minHeight: 30 })
                    .padding({ left: 14, right: 14, top: 4, bottom: 4 })
                    .borderRadius(15)
                    .backgroundColor(this.scope === 'city' ? ThemeService.tokens().text : this.tokens().overlay)
                    .onClick(() => {
                      this.changeScope('city');
                    })
                  Text('全国')
                    .fontSize(FontSize.CAPTION)
                    .fontColor(this.scope === 'national' ? this.tokens().canvas : this.tokens().text)
                    .constraintSize({ minHeight: 30 })
                    .padding({ left: 14, right: 14, top: 4, bottom: 4 })
                    .borderRadius(15)
                    .backgroundColor(this.scope === 'national' ? ThemeService.tokens().text : this.tokens().overlay)
                    .onClick(() => {
                      this.changeScope('national');
                    })
                  Blank()
                }
                .width('100%')

                Column() {
                  ForEach(this.board.entries, (entry: SeasonEntry) => {
                    this.boardRow(entry, this.board.self !== null && entry.user.id === this.board.self.user.id)
                    Divider().color(this.tokens().line).strokeWidth(1)
                  }, (entry: SeasonEntry) => entry.user.id)
                  if (this.board.entries.length === 0) {
                    Text('本赛季还没有人得分')
                      .fontSize(FontSize.CAPTION)
                      .fontColor(this.tokens().textSecondary)
                      .width('100%')
                      .padding(20)
                      .textAlign(TextAlign.Center)
                  }
                }
                .width('100%')
                .borderRadius(12)
                .backgroundColor(this.tokens().surface)
              }
              .padding({ left: 16, right: 16 })
            }
            .padding({ top: 4, bottom: 24 })
          }
          .width('100%')
          .layoutWeight(1)
          .scrollBar(BarState.Off)
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor(this.tokens().canvas)
    }
    .hideTitleBar(true)
    .backgroundColor(this.tokens().canvas)
  }
}
