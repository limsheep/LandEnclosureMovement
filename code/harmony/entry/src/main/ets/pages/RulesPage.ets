import { Copy } from '../common/Copy';
import { Format } from '../common/Format';
import { SeasonRules, SportConfig, TrackPolicy, sportConfig } from '../common/SportConfig';
import { FontSize, Space, ThemeTokens } from '../common/Theme';
import { Sport } from '../common/Types';
import { AppVersion } from '../common/Version';
import { BackButton } from '../components/BackButton';
import { ThemeService } from '../services/ThemeService';

/** 规则页里的一行门槛值。 */
class RuleThreshold {
  label: string = '';
  value: string = '';
}

/** 规则页里一张运动卡。 */
class SportRuleCard {
  sport: Sport = Sport.Run;
  label: string = '';
  thresholds: RuleThreshold[] = [];
}

/**
 * 圈地规则（可查）。
 *
 * 所有数字都从 `SportConfig` / `TrackPolicy` / `SeasonRules` 读，不在页面里写死：
 * 阈值哪天调了，这一页跟着变，不会变成第二套说法。
 */
@Component
export struct RulesPage {
  private cards: SportRuleCard[] = this.buildCards();

  private tokens(): ThemeTokens {
    return ThemeService.tokens();
  }

  private threshold(label: string, value: string): RuleThreshold {
    const item = new RuleThreshold();
    item.label = label;
    item.value = value;
    return item;
  }

  private cardFor(sport: Sport): SportRuleCard {
    const cfg: SportConfig = sportConfig(sport);
    const card = new SportRuleCard();
    card.sport = sport;
    card.label = Format.sportName(sport);
    card.thresholds.push(this.threshold('走回起点', cfg.closeThresholdM.toString() + ' m 以内'));
    card.thresholds.push(this.threshold('最短周长', cfg.minPerimeterM.toString() + ' m'));
    card.thresholds.push(this.threshold('最小面积', Format.area(cfg.minAreaM2)));
    card.thresholds.push(this.threshold('速度范围',
      cfg.speedBandMinKmh.toString() + ' – ' + cfg.speedBandMaxKmh.toString() + ' km/h'));
    return card;
  }

  private buildCards(): SportRuleCard[] {
    return [this.cardFor(Sport.Run), this.cardFor(Sport.Ride), this.cardFor(Sport.Walk)];
  }

  @Builder
  titleBar() {
    Row() {
      BackButton()
      Text(Copy.rulesTitle())
        .fontSize(FontSize.TITLE)
        .fontWeight(FontWeight.Bold)
        .fontColor(this.tokens().text)
        .margin({ left: 4 })
      Blank()
      Text('v' + AppVersion.NAME)
        .fontSize(FontSize.CAPTION)
        .fontColor(this.tokens().textSecondary)
    }
    .width('100%')
    .height(52)
    .padding({ left: 8, right: 16 })
  }

  @Builder
  sectionTitle(text: string) {
    Text(text)
      .fontSize(FontSize.CAPTION)
      .fontColor(this.tokens().textSecondary)
      .width('100%')
      .padding({ top: Space.L, bottom: Space.S })
  }

  @Builder
  body(text: string) {
    Text(text)
      .fontSize(FontSize.SMALL)
      .lineHeight(23)
      .fontColor(this.tokens().text)
      .width('100%')
  }

  @Builder
  bullet(text: string) {
    Row({ space: Space.S }) {
      Circle({ width: 4, height: 4 })
        .fill(this.tokens().textSecondary)
        .margin({ top: 8 })
      Text(text)
        .fontSize(FontSize.SMALL)
        .lineHeight(23)
        .fontColor(this.tokens().text)
        .layoutWeight(1)
    }
    .width('100%')
    .alignItems(VerticalAlign.Top)
  }

  @Builder
  thresholdRow(item: RuleThreshold) {
    Row() {
      Text(item.label)
        .fontSize(FontSize.SMALL)
        .fontColor(this.tokens().textSecondary)
      Blank()
      Text(item.value)
        .fontSize(FontSize.SMALL)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.tokens().text)
    }
    .width('100%')
    .constraintSize({ minHeight: 30 })
    .alignItems(VerticalAlign.Center)
  }

  @Builder
  sportCard(card: SportRuleCard) {
    Column({ space: Space.XS }) {
      Row({ space: Space.S }) {
        Circle({ width: 8, height: 8 })
          .fill(this.tokens().layer(card.sport))
        Text(card.label)
          .fontSize(FontSize.SMALL)
          .fontWeight(FontWeight.Medium)
          .fontColor(this.tokens().text)
      }
      .width('100%')
      ForEach(card.thresholds, (item: RuleThreshold) => {
        this.thresholdRow(item)
      }, (item: RuleThreshold) => card.sport + '|' + item.label)
    }
    .width('100%')
    .padding(Space.M)
    .borderRadius(14)
    .backgroundColor(this.tokens().overlay)
  }

  @Builder
  card() {
    Column() {
      this.sectionTitle('怎么算圈到一块地')
      this.body(Copy.rulesCloseIntro())
      this.bullet(Copy.rulesCloseDistance(sportConfig(Sport.Run).closeThresholdM))
      this.bullet(Copy.rulesCloseRing(sportConfig(Sport.Run).minPerimeterM,
        sportConfig(Sport.Run).minAreaM2))

      this.sectionTitle(Copy.rulesInvalidTitle())
      this.bullet(Copy.rulesInvalidOpen())
      this.bullet(Copy.rulesInvalidShort(TrackPolicy.MIN_DURATION_S))
      this.bullet(Copy.rulesInvalidSpeed())
      this.bullet(Copy.rulesInvalidBig())

      this.sectionTitle(Copy.rulesSportTable())
      Column({ space: Space.S }) {
        ForEach(this.cards, (card: SportRuleCard) => {
          this.sportCard(card)
        }, (card: SportRuleCard) => card.sport)
      }
      .width('100%')

      this.sectionTitle('圈到别人的地')
      this.body(Copy.rulesTransfer(Math.round(TrackPolicy.WHOLE_TRANSFER_RATIO * 100),
        TrackPolicy.MERGE_DISTANCE_M))

      this.sectionTitle('没网的时候')
      this.body(Copy.rulesOffline())

      this.sectionTitle('赛季分')
      this.body(Copy.rulesSeason(SeasonRules.MIN_GAIN_M2, SeasonRules.BASE_POINTS,
        SeasonRules.GRANT_MAX, SeasonRules.PER_WHOLE_POINTS, SeasonRules.TRANSFER_MAX))
      this.bullet(Copy.rulesWeek())

      this.sectionTitle('失去与夺回')
      this.body(Copy.rulesLost(SeasonRules.RECLAIM_DAYS))

      Text(Copy.rulesFooter())
        .fontSize(FontSize.CAPTION)
        .lineHeight(18)
        .fontColor(this.tokens().textSecondary)
        .width('100%')
        .padding({ top: Space.XL, bottom: Space.XL })
    }
    .width('100%')
    .padding({ left: Space.PAGE, right: Space.PAGE })
  }

  build() {
    NavDestination() {
      Column() {
        this.titleBar()
        Scroll() {
          Column() {
            Text(Copy.rulesIntro())
              .fontSize(FontSize.SMALL)
              .lineHeight(22)
              .fontColor(this.tokens().textSecondary)
              .width('100%')
              .padding({ left: Space.PAGE, right: Space.PAGE, top: Space.S })
            this.card()
          }
          .width('100%')
        }
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
      }
      .width('100%')
      .height('100%')
    }
    .hideTitleBar(true)
    .backgroundColor(this.tokens().canvas)
  }
}
