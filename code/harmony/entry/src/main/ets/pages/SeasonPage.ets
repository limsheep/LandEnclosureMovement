import { Format } from '../common/Format';
import { Palette, Space } from '../common/Theme';
import { Sport } from '../common/Types';
import { BountyItem, BountyResponse, SeasonEntry, SeasonLeaderboard, SeasonSummary } from '../services/ApiModels';
import { ApiClient } from '../services/ApiClient';
import { Nav } from '../services/Nav';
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
      Text('‹')
        .fontSize(26)
        .fontColor($r('app.color.ink'))
        .width(40)
        .height(40)
        .textAlign(TextAlign.Center)
        .onClick(() => {
          Nav.pop();
        })
      Text('赛季')
        .fontSize(20)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.ink'))
        .margin({ left: 4 })
      Blank()
      Text('第 ' + this.summary.weekId)
        .fontSize(10)
        .fontColor($r('app.color.ink_secondary'))
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  scoreCard() {
    Column({ space: 6 }) {
      Row() {
        Text('本赛季')
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
        Blank()
        Text('剩余 ' + this.remainingLabel())
          .fontSize(11)
          .fontColor($r('app.color.ink_secondary'))
      }
      .width('100%')
      Text(this.summary.points.toString())
        .fontSize(40)
        .fontWeight(FontWeight.Bold)
        .fontColor(Palette.layer(this.sport))
        .width('100%')
      Row() {
        Text('下一里程碑 ' + this.nextMilestone().toString())
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
        Blank()
        Text(this.summary.cityRank !== null
          ? '本城第 ' + this.summary.cityRank.toString()
          : '本城未上榜')
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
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
        .color(Palette.layer(this.sport))
        .backgroundColor($r('app.color.line'))
      Text('每日悬赏已完成 ' + this.completedBounties().toString() + ' / 3')
        .fontSize(10)
        .fontColor($r('app.color.ink_secondary'))
        .width('100%')
    }
    .width('100%')
    .padding(14)
    .borderRadius(14)
    .backgroundColor($r('app.color.sheet'))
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
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.ink'))
      Text('装饰奖励')
        .fontSize(10)
        .fontColor($r('app.color.ink_secondary'))
        .margin({ left: 8 })
      Blank()
      if (this.rewardClaimed(threshold)) {
        Text('已领取')
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
      } else if (this.summary.points >= threshold) {
        Text('领取')
          .fontSize(12)
          .fontColor(Palette.PAPER)
          .height(28)
          .padding({ left: 12, right: 12 })
          .borderRadius(14)
          .backgroundColor(Palette.layer(this.sport))
          .onClick(() => {
            this.claimReward(threshold);
          })
      } else {
        Text('未解锁')
          .fontSize(12)
          .fontColor($r('app.color.ink_secondary'))
      }
    }
    .width('100%')
    .height(44)
    .padding({ left: 12, right: 12 })
    .backgroundColor($r('app.color.paper'))
  }

  @Builder
  bountyCard(bounty: BountyItem) {
    Column({ space: 5 }) {
      Row() {
        Text(bounty.title)
          .fontSize(13)
          .fontWeight(FontWeight.Medium)
          .fontColor($r('app.color.ink'))
        Blank()
        Text(bounty.completed ? '已领取' : '+' + bounty.points.toString() + ' 分')
          .fontSize(11)
          .fontColor(bounty.completed ? Palette.PENDING : $r('app.color.ink_secondary'))
      }
      .width('100%')
      Text(bounty.description)
        .fontSize(10)
        .fontColor($r('app.color.ink_secondary'))
        .width('100%')
      Progress({
        value: Math.min(100, bounty.target <= 0 ? 0 : bounty.progress / bounty.target * 100),
        total: 100,
        type: ProgressType.Linear
      })
        .width('100%')
        .height(5)
        .color(bounty.completed ? Palette.PENDING : Palette.layer(this.sport))
        .backgroundColor($r('app.color.line'))
      Text(Math.min(bounty.progress, bounty.target).toString() + ' / ' +
        bounty.target.toString())
        .fontSize(9)
        .fontColor($r('app.color.ink_secondary'))
        .width('100%')
        .textAlign(TextAlign.End)
    }
    .width('100%')
    .padding(12)
    .borderRadius(12)
    .backgroundColor($r('app.color.sheet'))
  }

  @Builder
  boardRow(entry: SeasonEntry, mine: boolean) {
    Row({ space: 10 }) {
      Text(entry.rank.toString())
        .fontSize(13)
        .fontColor(entry.rank <= 3 ? Palette.PENDING : $r('app.color.ink_secondary'))
        .width(24)
      Text(entry.user.nickname)
        .fontSize(14)
        .fontColor($r('app.color.ink'))
        .layoutWeight(1)
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      Text(entry.points.toString() + ' 分')
        .fontSize(13)
        .fontWeight(mine ? FontWeight.Medium : FontWeight.Regular)
        .fontColor(mine ? Palette.layer(this.sport) : $r('app.color.ink'))
    }
    .width('100%')
    .height(44)
    .padding({ left: 14, right: 14 })
    .backgroundColor(mine ? $r('app.color.line') : $r('app.color.paper'))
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
              .color($r('app.color.ink_secondary'))
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.failed) {
          Column({ space: 12 }) {
            Text('赛季暂时打不开')
              .fontSize(15)
              .fontColor($r('app.color.ink'))
            Text('重新加载')
              .fontSize(14)
              .fontColor($r('app.color.ink'))
              .height(40)
              .padding({ left: 16, right: 16 })
              .borderRadius(20)
              .borderWidth(1)
              .borderColor($r('app.color.line'))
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
                    .fontSize(13)
                    .fontColor(this.sport === sport ? Palette.WHITE : $r('app.color.ink'))
                    .height(32)
                    .layoutWeight(1)
                    .textAlign(TextAlign.Center)
                    .borderRadius(16)
                    .backgroundColor(this.sport === sport ? Palette.layer(sport) : $r('app.color.sheet'))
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
                  .fontSize(12)
                  .fontColor($r('app.color.ink_secondary'))
                  .width('100%')
                Column({ space: 8 }) {
                  ForEach(this.bounties.bounties, (bounty: BountyItem) => {
                    this.bountyCard(bounty)
                  }, (bounty: BountyItem) => bounty.id)
                }
                .width('100%')

                Text('赛季奖励')
                  .fontSize(12)
                  .fontColor($r('app.color.ink_secondary'))
                  .width('100%')
                Column() {
                  ForEach(this.summary.milestones, (threshold: number) => {
                    this.rewardRow(threshold)
                    Divider().color($r('app.color.line')).strokeWidth(1)
                  }, (threshold: number) => threshold.toString())
                }
                .width('100%')
                .borderRadius(12)
                .backgroundColor($r('app.color.paper'))

                Row({ space: 8 }) {
                  Text('本城')
                    .fontSize(12)
                    .fontColor(this.scope === 'city' ? Palette.WHITE : $r('app.color.ink'))
                    .height(30)
                    .padding({ left: 14, right: 14 })
                    .borderRadius(15)
                    .backgroundColor(this.scope === 'city' ? Palette.INK : $r('app.color.sheet'))
                    .onClick(() => {
                      this.changeScope('city');
                    })
                  Text('全国')
                    .fontSize(12)
                    .fontColor(this.scope === 'national' ? Palette.WHITE : $r('app.color.ink'))
                    .height(30)
                    .padding({ left: 14, right: 14 })
                    .borderRadius(15)
                    .backgroundColor(this.scope === 'national' ? Palette.INK : $r('app.color.sheet'))
                    .onClick(() => {
                      this.changeScope('national');
                    })
                  Blank()
                }
                .width('100%')

                Column() {
                  ForEach(this.board.entries, (entry: SeasonEntry) => {
                    this.boardRow(entry, this.board.self !== null && entry.user.id === this.board.self.user.id)
                    Divider().color($r('app.color.line')).strokeWidth(1)
                  }, (entry: SeasonEntry) => entry.user.id)
                  if (this.board.entries.length === 0) {
                    Text('本赛季还没有人得分')
                      .fontSize(13)
                      .fontColor($r('app.color.ink_secondary'))
                      .width('100%')
                      .padding(20)
                      .textAlign(TextAlign.Center)
                  }
                }
                .width('100%')
                .borderRadius(12)
                .backgroundColor($r('app.color.paper'))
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
      .backgroundColor($r('app.color.paper'))
    }
    .hideTitleBar(true)
    .backgroundColor($r('app.color.paper'))
  }
}
