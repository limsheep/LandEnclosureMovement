/**
 * 体验逻辑 · 文案（Copy）
 *
 * 对应用例：CL-COPY-01 ~ CL-COPY-21。
 * 文案必须与 prd/UX.md 第 8 节一致；这里执行真实 Copy.ets，不复制一份字符串。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTypeScriptRuntime, importCommon } from '../lib/client-logic.mjs';

assertTypeScriptRuntime();
const { Copy } = await importCommon('Copy');
const { Sport, TerritoryResult } = await importCommon('Types');

function exportedCopyLines() {
  return [
    Copy.startCondition(Sport.Run), Copy.startCondition(Sport.Ride), Copy.startCondition(Sport.Walk),
    Copy.startTerritoryLine(Sport.Run), Copy.startTerritoryLine(Sport.Ride),
    Copy.startTerritoryLine(Sport.Walk),
    Copy.endConfirm(true, Sport.Run), Copy.endConfirm(false, Sport.Walk),
    Copy.resultTitle(TerritoryResult.Granted, Sport.Ride),
    Copy.resultTitle(TerritoryResult.Open, Sport.Run),
    Copy.resultTitle(TerritoryResult.TooShort, Sport.Run),
    Copy.resultTitle(TerritoryResult.Speed, Sport.Walk),
    Copy.resultTitle(TerritoryResult.TooBig, Sport.Run),
    Copy.resultTitle(TerritoryResult.TooSmall, Sport.Run),
    Copy.resultTitle(TerritoryResult.Rejected, Sport.Run),
    Copy.resultTitle(TerritoryResult.Offline, Sport.Run),
    Copy.resultTitle(TerritoryResult.Pending, Sport.Run),
    Copy.resultAux(TerritoryResult.Open, Sport.Run),
    Copy.resultAux(TerritoryResult.TooShort, Sport.Run),
    Copy.resultAux(TerritoryResult.Speed, Sport.Ride),
    Copy.resultAux(TerritoryResult.TooBig, Sport.Run),
    Copy.resultAux(TerritoryResult.TooSmall, Sport.Walk),
    Copy.resultAux(TerritoryResult.Rejected, Sport.Run),
    Copy.resultAux(TerritoryResult.Offline, Sport.Run),
    Copy.resultAux(TerritoryResult.Pending, Sport.Run),
    Copy.gainedFromOthers(20000, Sport.Run),
    Copy.mergedGain(351),
    Copy.layerTotal(30000, Sport.Run),
    Copy.abandon(Sport.Ride),
    Copy.deleteRecord(),
    Copy.emptyMap(),
    Copy.noTerritory(),
    Copy.emptyRecords(),
    Copy.emptyNotifications(),
    Copy.emptyLeaderboard(Sport.Walk),
    Copy.leaderboardSelfEmpty(),
    Copy.lostPartial('新主人', 20000, Sport.Run),
    Copy.lostWhole('新主人', 40000, Sport.Ride),
    Copy.sportLocked(),
    Copy.processRestored(Sport.Walk),
    Copy.loginCancelled(),
    Copy.locationDenied(),
    Copy.permissionLocationTitle(),
    Copy.permissionLocationBody(),
    Copy.permissionBackgroundTitle(),
    Copy.permissionBackgroundBody(),
    Copy.backgroundOnlyForeground(),
    Copy.signalGood(),
    Copy.signalWeak(),
    Copy.territoriesTruncated(),
    Copy.networkError(),
    Copy.deleteAccountHint(),
    Copy.territoryGone(),
    Copy.layerLost(39908.71),
    Copy.loginFailureReason(1001500001),
    Copy.loginFailureReason(1001502001),
    Copy.loginFailureReason(1001502003),
    Copy.loginFailureReason(1001502005),
    Copy.loginFailureReason(1001502009),
    Copy.loginFailureReason(1001502014),
    Copy.loginFailureReason(0)
  ];
}

test('CL-COPY-01 登录与登录取消文案', () => {
  assert.equal(Copy.loginCancelled(), '需要华为账号才能把领地记到你名下');
});

test('CL-COPY-02 空地图提示与摘要卡空态', () => {
  assert.equal(Copy.emptyMap(), '沿路边走回起点附近，圈中的范围就会成为你的领地。');
  assert.equal(Copy.noTerritory(), '绕完一圈后出现在这里');
});

test('CL-COPY-03 开始确认：闭合阈值按层替换', () => {
  assert.equal(
    Copy.startCondition(Sport.Run),
    '回到路径上已经走过的位置，距离小于 30 米，这一圈才能收下。'
  );
  assert.equal(
    Copy.startCondition(Sport.Ride),
    '回到路径上已经走过的位置，距离小于 40 米，这一圈才能收下。'
  );
  assert.equal(
    Copy.startCondition(Sport.Walk),
    '回到路径上已经走过的位置，距离小于 35 米，这一圈才能收下。'
  );
  assert.equal(
    Copy.startTerritoryLine(Sport.Run),
    '圈住的范围计入跑步领地。盖住别人的部分会改归你。'
  );
  assert.equal(
    Copy.startTerritoryLine(Sport.Walk),
    '圈住的范围计入步行领地。盖住别人的部分会改归你。'
  );
});

test('CL-COPY-04 结束确认：可收口与不可收口两种文案', () => {
  assert.equal(
    Copy.endConfirm(true, Sport.Run),
    '结束后将结算跑步领地。和别人重叠的部分会改归你。'
  );
  assert.equal(
    Copy.endConfirm(false, Sport.Run),
    '还没有闭合。结束后会保存这次跑步，不会新增领地。'
  );
  assert.equal(
    Copy.endConfirm(false, Sport.Walk),
    '还没有闭合。结束后会保存这次步行，不会新增领地。'
  );
});

test('CL-COPY-05 运动中状态条同时只显示优先级最高的一条', () => {
  // 信号弱 > 可收口 > 太小 > 还差 n 米 > 自动暂停
  assert.equal(
    Copy.statusLine(Sport.Run, true, true, true, 20, true),
    '信号弱，这段暂时不画进轨迹'
  );
  assert.equal(Copy.statusLine(Sport.Run, false, true, true, 20, true), '现在结束就可以收口');
  assert.equal(Copy.statusLine(Sport.Run, false, false, true, 20, true), '这圈还太小，再绕大一点');
  assert.equal(Copy.statusLine(Sport.Run, false, false, false, 18, true), '再靠近 18 米就可以收口');
  assert.equal(
    Copy.statusLine(Sport.Walk, false, false, false, 0, true),
    '你停了一会儿，步行已暂停'
  );
  assert.equal(Copy.statusLine(Sport.Run, false, false, false, 0, false), '');
});

test('CL-COPY-06 收口与信号弱文案', () => {
  assert.equal(Copy.signalGood(), '信号良好');
  assert.equal(Copy.signalWeak(), '信号弱，先到空旷处');
  assert.equal(Copy.locationDenied(), '还不能记录轨迹。');
});

test('CL-COPY-07 自动暂停按运动层替换', () => {
  assert.equal(Copy.statusLine(Sport.Run, false, false, false, 0, true), '你停了一会儿，跑步已暂停');
  assert.equal(Copy.statusLine(Sport.Ride, false, false, false, 0, true), '你停了一会儿，骑行已暂停');
  assert.equal(Copy.statusLine(Sport.Walk, false, false, false, 0, true), '你停了一会儿，步行已暂停');
});

test('CL-COPY-08 结算标题覆盖全部结果枚举', () => {
  assert.equal(Copy.resultTitle(TerritoryResult.Granted, Sport.Run), '这圈已计入跑步领地');
  assert.equal(Copy.resultTitle(TerritoryResult.Granted, Sport.Ride), '这圈已计入骑行领地');
  assert.equal(Copy.resultTitle(TerritoryResult.Granted, Sport.Walk), '这圈已计入步行领地');
  assert.equal(Copy.resultTitle(TerritoryResult.Open, Sport.Run), '这次还没有圈上');
  assert.equal(Copy.resultTitle(TerritoryResult.TooShort, Sport.Run), '时间太短，还不能圈地');
  assert.equal(Copy.resultTitle(TerritoryResult.Speed, Sport.Ride), '速度不像骑行，这次不计入领地');
  assert.equal(Copy.resultTitle(TerritoryResult.Speed, Sport.Walk), '速度不像步行，这次不计入领地');
  assert.equal(Copy.resultTitle(TerritoryResult.TooBig, Sport.Run), '这一圈太大，超出单次上限');
  assert.equal(Copy.resultTitle(TerritoryResult.TooSmall, Sport.Run), '圈住的范围还不到最小面积');
  assert.equal(Copy.resultTitle(TerritoryResult.Rejected, Sport.Run), '这次轨迹没有通过校验');
  assert.equal(Copy.resultTitle(TerritoryResult.Offline, Sport.Run), '网络恢复后确认领地');
  assert.equal(Copy.resultTitle(TerritoryResult.Pending, Sport.Run), '正在确认领地');
});

test('CL-COPY-09 结算辅助文案覆盖全部结果枚举', () => {
  assert.equal(
    Copy.resultAux(TerritoryResult.Open, Sport.Run),
    '回到已经走过的位置附近再结束，领地才会落下'
  );
  assert.equal(Copy.resultAux(TerritoryResult.TooShort, Sport.Run), '运动记录已保存');
  assert.equal(
    Copy.resultAux(TerritoryResult.Speed, Sport.Ride),
    '换成对应的运动再圈一次。记录已保存'
  );
  assert.equal(
    Copy.resultAux(TerritoryResult.TooBig, Sport.Run),
    '把一圈收在 2 km² 以内再试。记录已保存'
  );
  assert.equal(
    Copy.resultAux(TerritoryResult.TooBig, Sport.Ride),
    '把一圈收在 20 km² 以内再试。记录已保存'
  );
  assert.equal(
    Copy.resultAux(TerritoryResult.TooSmall, Sport.Walk),
    '再向外扩一圈。记录已保存'
  );
  assert.equal(
    Copy.resultAux(TerritoryResult.Rejected, Sport.Run),
    '这段轨迹点没有通过服务端校验，记录已保存'
  );
  assert.equal(Copy.resultAux(TerritoryResult.Offline, Sport.Run), '轨迹已经在手机里');
  assert.equal(Copy.resultAux(TerritoryResult.Pending, Sport.Walk), '已保存这次步行');
  assert.equal(Copy.resultAux(TerritoryResult.Granted, Sport.Run), '');
});

test('CL-COPY-10 已发放补充句：来自他人、合并、当前总值', () => {
  assert.equal(Copy.gainedFromOthers(20000, Sport.Run), '其中 0.02 km² 来自其他跑步者');
  assert.equal(Copy.gainedFromOthers(30000, Sport.Ride), '其中 0.03 km² 来自其他骑行者');
  assert.equal(Copy.mergedGain(351), '与你原来的领地合并后，净增 351 m²');
  assert.equal(Copy.layerTotal(30000, Sport.Run), '跑步领地现在是 0.03 km²');
});

test('CL-COPY-11 记录列表空态（未发放短句见 CL-FMT-13）', () => {
  assert.equal(Copy.emptyRecords(), '还没有运动。去地图上开始第一次。');
});

test('CL-COPY-12 放弃领地二次确认文案', () => {
  assert.equal(
    Copy.abandon(Sport.Ride),
    '放弃后，这块骑行领地变为无主，不会退给之前的主人。'
  );
  assert.equal(
    Copy.abandon(Sport.Walk),
    '放弃后，这块步行领地变为无主，不会退给之前的主人。'
  );
});

test('CL-COPY-13 删除记录二次确认文案', () => {
  assert.equal(
    Copy.deleteRecord(),
    '删除后这条轨迹不再出现。已经计入地图的领地保持不变。'
  );
});

test('CL-COPY-14 空状态文案', () => {
  assert.equal(Copy.emptyNotifications(), '领地变化会出现在这里。');
  assert.equal(Copy.emptyLeaderboard(Sport.Run), '这个范围还没有跑步领地。');
  assert.equal(Copy.emptyLeaderboard(Sport.Walk), '这个范围还没有步行领地。');
});

test('CL-COPY-15 榜单本人空态与地图截断提示', () => {
  assert.equal(Copy.leaderboardSelfEmpty(), '绕出第一圈后出现在榜上');
  assert.equal(Copy.territoriesTruncated(), '领地太多，放大地图查看');
  assert.equal(Copy.networkError(), '领地没有更新');
});

test('CL-COPY-16 被覆盖通知文案（部分失去 / 整块失去）', () => {
  assert.equal(Copy.lostPartial('新主人', 20000, Sport.Run), '新主人 圈走了你 0.02 km² 的跑步领地');
  assert.equal(Copy.lostWhole('新主人', 40000, Sport.Run), '新主人 圈走了你的一整块跑步领地，0.04 km²');
  assert.equal(Copy.lostPartial('阿乙', 1200, Sport.Walk), '阿乙 圈走了你 1,200 m² 的步行领地');
});

test('CL-COPY-17 运动层锁定与进程恢复文案', () => {
  assert.equal(Copy.sportLocked(), '这次运动结束前不能换类型');
  assert.equal(Copy.processRestored(Sport.Walk), '上次步行还在记录，已为你接上');
  assert.equal(Copy.processRestored(Sport.Ride), '上次骑行还在记录，已为你接上');
});

test('CL-COPY-18 权限说明与后台记录说明', () => {
  assert.equal(Copy.permissionLocationTitle(), '需要你的位置来画下这一圈');
  assert.equal(
    Copy.permissionLocationBody(),
    '位置只在运动中持续记录。别人看到的是结算后的领地，不是你的实时位置。'
  );
  assert.equal(Copy.permissionBackgroundTitle(), '锁屏后继续记录');
  assert.equal(
    Copy.permissionBackgroundBody(),
    '切到其他应用或锁屏时，圈地运动要继续记轨迹，闭合才算得准。'
  );
  assert.equal(Copy.backgroundOnlyForeground(), '回到应用才能继续画轨迹');
});

test('CL-COPY-19 注销账号后果提示', () => {
  assert.equal(
    Copy.deleteAccountHint(),
    '三层领地都会释放为无主；运动记录和账本会删除；榜单上不再出现你。'
  );
  assert.equal(Copy.territoryGone(), '这块领地后来又变化了');
});

test('CL-COPY-20 所有面向用户的文案不使用感叹号', () => {
  for (const line of exportedCopyLines()) {
    assert.equal(typeof line, 'string');
    assert.ok(!line.includes('!'), `文案含半角感叹号：${line}`);
    assert.ok(!line.includes('！'), `文案含全角感叹号：${line}`);
  }
});

test('CL-COPY-21 华为登录失败给原因、不给错误码', () => {  const cases = [
    [1001500001, '当前安装包的签名和华为账号平台登记的不一致，需要重新打包后再试'],
    [1001502001, '手机还没登录华为账号，先在系统设置里登录华为账号再试'],
    [1001502003, '应用的账号配置对不上，暂时不能使用华为账号登录'],
    [1001502005, '连不上华为账号服务，检查一下手机网络后再试'],
    [1001502009, '华为账号服务暂时不稳定，过一会儿再试'],
    [1001502014, '这台设备不支持这种华为账号登录方式'],
    [0, '华为账号登录没有完成，请稍后重试'],
    [999999, '华为账号登录没有完成，请稍后重试']
  ];
  for (const [code, text] of cases) {
    assert.equal(Copy.loginFailureReason(code), text);
    // 用户看到的是原因，不是一串数字；错误码只进日志。
    assert.ok(!/\d{3,}/.test(text), `原因里不要出现错误码：${text}`);
  }
});

test('CL-COPY-22 圈到过但当前没有领地：说「已失去」，不说「去绕一圈」', () => {
  assert.equal(Copy.layerLost(1077586.73), '已失去 1.08 km²');
  assert.equal(Copy.layerLost(39908.71), '已失去 0.04 km²');
  // 「去绕一圈」是“从没圈成过”的说法，圈过又没了不能这么写。
  assert.ok(!Copy.layerLost(1077586.73).includes('去绕一圈'));
});
