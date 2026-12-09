import { Format } from './Format';
import { sportConfig } from './SportConfig';
import { Sport, TerritoryResult } from './Types';

/** 文案统一放这里，对应 UX 第 8 节，避免页面各写一份。 */
export class Copy {
  static sport(sport: Sport): string {
    return Format.sportName(sport);
  }

  /** 运动中状态条，按优先级只取一条（UX 5.3）。 */
  static statusLine(sport: Sport, signalWeak: boolean, canClose: boolean, closeButSmall: boolean,
    needCloserM: number, autoPaused: boolean): string {
    if (signalWeak) {
      return '信号弱，这段暂时不画进轨迹';
    }
    if (canClose) {
      return '现在结束就可以收口';
    }
    if (closeButSmall) {
      return '这圈还太小，再绕大一点';
    }
    if (needCloserM > 0) {
      return '再靠近 ' + needCloserM + ' 米就可以收口';
    }
    if (autoPaused) {
      return '你停了一会儿，' + Format.sportName(sport) + '已暂停';
    }
    return '';
  }

  static startCondition(sport: Sport): string {
    const cfg = sportConfig(sport);
    return '回到路径上已经走过的位置，距离小于 ' + cfg.closeThresholdM +
      ' 米，这一圈才能收下。';
  }

  static startTerritoryLine(sport: Sport): string {
    return '圈住的范围计入' + Format.sportName(sport) + '领地。盖住别人的部分会改归你。';
  }

  static endConfirm(canClose: boolean, sport: Sport): string {
    if (canClose) {
      return '结束后将结算' + Format.sportName(sport) + '领地。和别人重叠的部分会改归你。';
    }
    return '还没有闭合。结束后会保存这次' + Format.sportName(sport) + '，不会新增领地。';
  }

  static resultTitle(result: TerritoryResult, sport: Sport): string {
    switch (result) {
      case TerritoryResult.Granted:
        return '这圈已计入' + Format.sportName(sport) + '领地';
      case TerritoryResult.Open:
        return '这次还没有圈上';
      case TerritoryResult.TooShort:
        return '时间太短，还不能圈地';
      case TerritoryResult.Speed:
        return '速度不像' + Format.sportName(sport) + '，这次不计入领地';
      case TerritoryResult.TooBig:
        return '这一圈太大，超出单次上限';
      case TerritoryResult.TooSmall:
        return '圈住的范围还不到最小面积';
      case TerritoryResult.Rejected:
        return '这次轨迹没有通过校验';
      case TerritoryResult.Offline:
        return '网络恢复后确认领地';
      default:
        return '正在确认领地';
    }
  }

  static resultAux(result: TerritoryResult, sport: Sport): string {
    switch (result) {
      case TerritoryResult.Open:
        return '回到已经走过的位置附近再结束，领地才会落下';
      case TerritoryResult.TooShort:
        return '运动记录已保存';
      case TerritoryResult.Speed:
        return '换成对应的运动再圈一次。记录已保存';
      case TerritoryResult.TooBig:
        return '把一圈收在 ' + Format.maxAreaLabel(sportConfig(sport).maxAreaM2) + ' 以内再试。记录已保存';
      case TerritoryResult.TooSmall:
        return '再向外扩一圈。记录已保存';
      case TerritoryResult.Rejected:
        return '这段轨迹点没有通过服务端校验，记录已保存';
      case TerritoryResult.Offline:
        return '轨迹已经在手机里';
      case TerritoryResult.Pending:
        return '已保存这次' + Format.sportName(sport);
      default:
        return '';
    }
  }

  static pendingTitle(): string {
    return '正在确认领地';
  }

  /** 运动中没网时的提示条：先说清记录不受影响，再说会自动补。 */
  static offlineRunBanner(): string {
    return '没有网络，轨迹先存在这台手机，联网后自动确认领地';
  }

  /** 地图页离线提示：地图需要网络，但记录与跑步本身不受影响。 */
  static offlineMapHint(): string {
    return '离线：地图需要网络，跑步记录照常保存';
  }

  /** 后台定位没开：息屏会被系统挂起，轨迹会断，必须说清楚后果。 */
  static backgroundLimitedBanner(): string {
    return '后台定位没开，息屏后轨迹可能断。点开长任务再跑';
  }

  /** 提示条上的补救动作。 */
  static backgroundLimitedAction(): string {
    return '开启';
  }

  static gainedFromOthers(areaM2: number, sport: Sport): string {
    return '其中 ' + Format.area(areaM2) + ' 来自其他' + Format.sportName(sport) + '者';
  }

  static mergedGain(netGainM2: number): string {
    return '与你原来的领地合并后，净增 ' + Format.area(netGainM2);
  }

  static layerTotal(areaM2: number, sport: Sport): string {
    return Format.sportName(sport) + '领地现在是 ' + Format.area(areaM2);
  }

  static abandon(sport: Sport): string {
    return '放弃后，这块' + Format.sportName(sport) + '领地变为无主，不会退给之前的主人。';
  }

  /**
   * 当前一块领地都没有、但历史上圈到过时的说明。
   * 「去绕一圈」会让用户以为从来没圈成过，这里要区分「没圈过」和「圈过又没了」。
   */
  static layerLost(areaM2: number): string {
    return '已失去 ' + Format.area(areaM2);
  }

  static deleteRecord(): string {
    return '删除后这条轨迹不再出现。已经计入地图的领地保持不变。';
  }

  static emptyMap(): string {
    return '沿路边走回起点附近，圈中的范围就会成为你的领地。';
  }

  static noTerritory(): string {
    return '绕完一圈后出现在这里';
  }

  static emptyRecords(): string {
    return '还没有运动。去地图上开始第一次。';
  }

  static emptyNotifications(): string {
    return '领地变化会出现在这里。';
  }

  static emptyLeaderboard(sport: Sport): string {
    return '这个范围还没有' + Format.sportName(sport) + '领地。';
  }

  static leaderboardSelfEmpty(): string {
    return '绕出第一圈后出现在榜上';
  }

  static lostPartial(nickname: string, areaM2: number, sport: Sport): string {
    return nickname + ' 圈走了你 ' + Format.area(areaM2) + ' 的' + Format.sportName(sport) + '领地';
  }

  static lostWhole(nickname: string, areaM2: number, sport: Sport): string {
    return nickname + ' 圈走了你的一整块' + Format.sportName(sport) + '领地，' + Format.area(areaM2);
  }

  static sportLocked(): string {
    return '这次运动结束前不能换类型';
  }

  static processRestored(sport: Sport): string {
    return '上次' + Format.sportName(sport) + '还在记录，已为你接上';
  }

  static loginCancelled(): string {
    return '需要华为账号才能把领地记到你名下';
  }

  /**
   * 华为账号登录没有完成时给用户看的原因（不出现错误码；错误码只进日志）。
   * 对应 Account Kit 的常见错误码；未知码也给一句能读懂的话。
   */
  static loginFailureReason(code: number): string {
    switch (code) {
      case 1001500001:
        return '当前安装包的签名和华为账号平台登记的不一致，需要重新打包后再试';
      case 1001502001:
        return '手机还没登录华为账号，先在系统设置里登录华为账号再试';
      case 1001502003:
        return '应用的账号配置对不上，暂时不能使用华为账号登录';
      case 1001502005:
        return '连不上华为账号服务，检查一下手机网络后再试';
      case 1001502009:
        return '华为账号服务暂时不稳定，过一会儿再试';
      case 1001502014:
        return '这台设备不支持这种华为账号登录方式';
      default:
        return '华为账号登录没有完成，请稍后重试';
    }
  }

  static locationDenied(): string {
    return '还不能记录轨迹。';
  }

  static permissionLocationTitle(): string {
    return '需要你的位置来画下这一圈';
  }

  static permissionLocationBody(): string {
    return '位置只在运动中持续记录。别人看到的是结算后的领地，不是你的实时位置。';
  }

  static permissionBackgroundTitle(): string {
    return '锁屏后继续记录';
  }

  static permissionBackgroundBody(): string {
    return '切到其他应用或锁屏时，圈地运动要继续记轨迹，闭合才算得准。';
  }

  static backgroundOnlyForeground(): string {
    return '回到应用才能继续画轨迹';
  }

  static signalGood(): string {
    return '信号良好';
  }

  static signalWeak(): string {
    return '信号弱，先到空旷处';
  }

  static territoriesTruncated(): string {
    return '领地太多，放大地图查看';
  }

  static networkError(): string {
    return '领地没有更新';
  }

  static deleteAccountHint(): string {
    return '三层领地都会释放为无主；运动记录和账本会删除；榜单上不再出现你。';
  }

  static territoryGone(): string {
    return '这块领地后来又变化了';
  }

  /**
   * 记录列表把「没走成圈」的短记录收起来（2.2.1 体验修正）。
   * 之前 0 m / 6 秒的记录按时间平铺，真实记录被挤到第二屏。
   */
  static hiddenRecords(count: number): string {
    return '另有 ' + count + ' 条没走成圈';
  }

  static hiddenRecordsHint(): string {
    return '距离太短或没绕回起点';
  }

  static hiddenRecordsExpand(): string {
    return '展开';
  }

  static hiddenRecordsCollapse(): string {
    return '收起';
  }

  /** 城市战绩里「有运动次数但没拿到面积」的情况，比 0 m² 更好懂。 */
  static cityNoLoop(): string {
    return '未成圈';
  }

  static hintGotIt(): string {
    return '知道了';
  }

  static startSport(): string {
    return '开始';
  }

  /** 记录详情里未闭合的解释，避免只给一个结论词。 */
  static unclosedExplain(): string {
    return '没绕回起点附近，这一趟不算领地。下次沿原路走回起点再结束。';
  }

  static emptyLeaderboardHint(): string {
    return '同一个城市里先圈到地的人会排在前面。';
  }

  static emptyLostHint(): string {
    return '被圈走的地会记在这里，方便你找回来。';
  }

  static emptyNotificationsHint(): string {
    return '有人圈走你的地、领地结算，都会在这里留一条。';
  }

  /** 圈地规则页（可查，避免只在提示里出现「未闭合」这类结论词）。 */
  static rulesTitle(): string {
    return '圈地规则';
  }

  static rulesEntry(): string {
    return '圈地规则';
  }

  static rulesEntryHint(): string {
    return '面积、收口、夺回怎么算';
  }

  static rulesIntro(): string {
    return '这些是规则本身，不是提示。看完再决定怎么跑，能省掉大部分「为什么没算」的疑问。';
  }

  static rulesCloseIntro(): string {
    return '一圈要能合上，才算圈出一块地。两件事同时成立：';
  }

  static rulesCloseDistance(distanceM: number): string {
    return '结束前走回起点 ' + distanceM.toString() + ' m 以内';
  }

  static rulesCloseRing(perimeterM: number, areaM2: number): string {
    return '这一圈周长至少 ' + perimeterM.toString() + ' m、面积至少 ' + areaM2.toString() + ' m²';
  }

  static rulesSportTable(): string {
    return '三种运动门槛不同，步行门槛最低';
  }

  static rulesTransfer(ratioPercent: number, mergeM: number): string {
    return ratioPercent.toString() +
      '% 以上整块归你，其余只切走与你的轨迹相交的部分；' +
      '自己的地在 ' + mergeM.toString() + ' m 内会自动并成一块。';
  }

  static rulesInvalidTitle(): string {
    return '这些情况不算数';
  }

  static rulesInvalidOpen(): string {
    return '没回到起点附近，圈没合上';
  }

  static rulesInvalidShort(durationS: number): string {
    return '时长不到 ' + durationS.toString() + ' 秒';
  }

  static rulesInvalidSpeed(): string {
    return '速度超出该运动的范围，见上面的门槛表';
  }

  static rulesInvalidBig(): string {
    return '单次面积超出该运动的上限';
  }

  static rulesOffline(): string {
    return '轨迹先存在这台手机，联网后自动结算；结算前别人看到的地仍是原主，没结算成功的可以重试。';
  }

  static rulesSeason(minAreaM2: number, base: number, cap: number, perWhole: number, transferCap: number): string {
    return '净增或从别人手里拿到 ' + minAreaM2.toString() + ' m² 以上才有分，' +
      base.toString() + ' 分起、每 2000 m² 加 1 分、单次最多 ' + cap.toString() + ' 分；' +
      '整块夺回每块加 ' + perWhole.toString() + ' 分、最多 ' + transferCap.toString() + ' 分。';
  }

  static rulesWeek(): string {
    return '赛季按自然周算：周一 00:00 到周日 24:00，剩多少时间在赛季页顶部。';
  }

  static rulesLost(days: number): string {
    return '地被圈走就失去；' + days.toString() + ' 天内回到失地位置、圈住一半以上，记一次夺回。';
  }

  static rulesFooter(): string {
    return '规则随版本更新，以本页和结算结果为准。';
  }

  static openRules(): string {
    return '看规则';
  }

  /** 一个位置点都没有：不是「轨迹不合规」，而是根本没拿到定位。 */
  static noFixTitle(): string {
    return '这次没有记录到位置';
  }

  static noFixAux(): string {
    return '定位没开或一直在原地时，拿不到轨迹点。记录已保存，去空旷一点的地方再试。';
  }

  /** 战报卡：两种风格，默认「战报」。 */
  static battleStyleLabel(): string {
    return '卡片风格';
  }

  static battleStyleDispatch(): string {
    return '战报';
  }

  static battleStyleSurvey(): string {
    return '测绘图版';
  }

  static battleSerial(no: string): string {
    return '战报第 ' + no + ' 号';
  }

  static battleSerialShort(no: string): string {
    return '战 报 第 ' + no + ' 号';
  }

  static battleTagline(): string {
    return '每一块地，都有出处。';
  }

  static battleMaker(): string {
    return '圈 地 运 动 · 制 图 局';
  }

  static battleHolder(): string {
    return '持 有 者';
  }

  static battleAnonymous(): string {
    return '匿名跑者';
  }

  static battleSurveyTitle(): string {
    return '测 绘 图 版';
  }

  static battleSurveyMaker(): string {
    return '圈地运动 · 制图局';
  }

  static battleSurveyScale(): string {
    return '图幅 1:2 000';
  }

  static battleSurveyNorth(): string {
    return '北 ↑';
  }

  static battleSurveyPerimeter(perimeter: string): string {
    return '周长 ' + perimeter + ' m';
  }

  static battleSurveyNote(): string {
    return '量算：WGS84 经纬度按球面近似计算面积与周长，四舍五入到米；本图只保留领地轮廓，不含轨迹点。';
  }

  static battleLegend(sportName: string): string {
    return sportName + '领地 · 已结算';
  }

  static battleArea(): string {
    return '面 积';
  }

  static battlePerimeter(): string {
    return '周 长';
  }

  static battleStatus(): string {
    return '状 态';
  }

  static battleSerialLabel(): string {
    return '图 号';
  }

  static battleSealed(): string {
    return '已 落 印';
  }

  static battleSquareMeters(): string {
    return '平 方 米';
  }

  static battleSquareKilometers(): string {
    return '平 方 公 里';
  }

  static battleSilhouetteOnly(): string {
    return '战报卡只包含领地剪影与面积，不含轨迹点或精确位置。';
  }

  static battleSaved(): string {
    return '已保存到相册，图库「照片」里能看到';
  }

  static battleSaveEmpty(): string {
    return '没有保存';
  }

  static battleSaveFailed(): string {
    return '保存没有完成，请重试';
  }
}
