/**
 * 源码契约 · 记录详情分享战报 / 面积单位
 *
 * 对应用例：EXP-REC-17（安卓记录详情分享入口）、EXP-REC-18（鸿蒙记录详情分享入口）、
 * EXP-MINE-10（安卓面积单位统一 km²）。
 *
 * 两个平台都只认「圈成了」的记录：result = granted 且带上结算写下的 territoryId。
 * 这里只守结构与门槛，视觉由真机截图覆盖。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readEts } from '../lib/source.mjs';
import { ROOT } from '../lib/paths.mjs';

const DETAIL = readEts('pages/RecordDetailPage.ets');
const TYPES = readEts('common/Types.ets');
const LOCAL = readEts('services/LocalSession.ets');
const RECORDS = readEts('services/RecordsService.ets');

const ANDROID_SRC = path.join(ROOT, 'code', 'android', 'app', 'src', 'main', 'kotlin', 'com', 'landenclosure', 'app');
const android = (relative) => fs.readFileSync(path.join(ANDROID_SRC, relative), 'utf8');

const MODELS = android(path.join('data', 'Models.kt'));
const GEO = android(path.join('data', 'Geo.kt'));
const DETAIL_ANDROID = android(path.join('ui', 'screens', 'RecordDetailScreen.kt'));
const NAV_ANDROID = android(path.join('ui', 'MainNav.kt'));
const MINE_ANDROID = android(path.join('ui', 'screens', 'MineScreen.kt'));
const SETTLEMENT_SERVER = fs.readFileSync(path.join(ROOT, 'code', 'server', 'src', 'settlement.js'), 'utf8');
const STORE_SERVER = fs.readFileSync(path.join(ROOT, 'code', 'server', 'src', 'store.js'), 'utf8');

test('EXP-REC-17 安卓记录详情：只有圈成了且带领地 id 的记录才显示分享按钮', () => {
  assert.ok(MODELS.includes('val territoryId: String? = null'), '会话摘要要带 territoryId');
  assert.ok(DETAIL_ANDROID.includes('onOpenBattleReport: (String) -> Unit'), '详情页要能打开战报卡');
  assert.ok(DETAIL_ANDROID.includes('Icons.Rounded.Share'), '右上角用分享图标');
  const guarded = DETAIL_ANDROID.split('val territoryId = session.territoryId')[1].split('CircleIconButton(')[0];
  assert.ok(guarded.includes('session.resultValue == TerritoryResult.Granted'), '只有 granted 才给入口');
  assert.ok(guarded.includes('!territoryId.isNullOrBlank()'), '且必须有领地 id');
  assert.ok(DETAIL_ANDROID.includes('onClick = { onOpenBattleReport(territoryId) }'), '点击进战报卡');
  assert.ok(NAV_ANDROID.includes('onOpenBattleReport = { id -> nav.navigate(Routes.battleReport(id)) }'),
    '导航到 territory/{id}/battle');
  assert.ok(!DETAIL_ANDROID.includes('TerritoryResult.Open -> "领地已合并"'),
    'Open 是没闭合，不该说成合并');
});

test('EXP-REC-18 鸿蒙记录详情：分享按钮同样只看 granted + territoryId，并进战报页', () => {
  assert.ok(TYPES.includes('territoryId: string | null = null;'), 'SessionSummary 要带 territoryId');
  assert.ok(LOCAL.includes("territoryId: string = '';"), '本地记录要存 territoryId');
  assert.ok(RECORDS.includes('session.territoryId = summary.territoryId ?? '), '云端记录要回填 territoryId');
  const canShare = DETAIL.split('private canShare(): boolean {')[1].split('}')[0];
  assert.ok(canShare.includes('item.result === TerritoryResult.Granted'), '只有 granted 才给入口');
  assert.ok(canShare.includes('item.territoryId.length > 0'), '且必须有领地 id');
  assert.ok(DETAIL.includes("AppIcon({ name: 'share'"), '右上角用 AppIcon 的 share');
  assert.ok(DETAIL.includes('Nav.push(Nav.BATTLE_REPORT)'), '点击进战报页');
  assert.ok(DETAIL.includes('Nav.params.territoryId = item.territoryId;'), '把领地 id 传过去');
});

test('EXP-MINE-10 安卓面积单位统一「平方千米」，不再出现公顷', () => {
  const area = GEO.split('fun formatArea(areaM2: Double): String = when {')[1].split('fun formatDuration')[0];
  assert.ok(!area.includes('公顷'), 'formatArea 里不能再有公顷');
  assert.ok(area.includes('km²'), '大面积用 km²');
  assert.ok(area.includes('m²'), '小面积仍用 m²');
  assert.ok(MINE_ANDROID.includes('areaText.split('), '我的页数值与单位拆开，避免 km² 折行');
});

test('服务端：结算成功时把领地 id 写进会话，供记录详情开战报卡', () => {
  assert.ok(SETTLEMENT_SERVER.includes('let grantedTerritoryId = null;'), '结算要记下圈出的领地 id');
  assert.ok(SETTLEMENT_SERVER.includes('territoryId: grantedTerritoryId'), 'finish 里带上 territoryId');
  assert.ok(STORE_SERVER.includes('territoryId: session.finish?.territoryId ?? null'),
    '会话摘要透出 territoryId，没圈成为 null');
});
