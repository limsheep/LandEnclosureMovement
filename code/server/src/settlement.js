/**
 * PRD 7.4 结算领地。
 *
 * 顺序严格为：幂等 → 时长 → 闭合 → 速度 → 单次上限 → 最小面积 → 覆盖结算。
 * 所有几何计算先在内存里算出完整计划，再一次性写库；这样布尔运算失败时
 * 不会留下半结算状态。finish 的串行化由 API 层按运动层加锁完成。
 */

import {
  bboxIntersects,
  bboxOfGeometry,
  bridgePolygon,
  cleanMultiPolygon,
  closestBoundaryPair,
  differenceGeometries,
  emptyMultiPolygon,
  geometryAreaM2,
  geometryBoundaryDistanceM,
  intersectionAreaM2,
  simplifyGeometry,
  splitPolygonComponents,
  unionGeometries
} from './geo.js';
import {
  RESULTS,
  TRACK_POLICY,
  rejectReason,
  sportConfig
} from './config.js';
import { checkSpeed } from './speed.js';
import { computeTrackStats, extractClosure } from './closure.js';
import { appendPointBatch } from './points.js';
import { ApiError } from './errors.js';
import { round, sessionSummary } from './store.js';

const EPS = TRACK_POLICY.GEOMETRY_EPSILON_M2;

function territoryArea(territory) {
  if (Number.isFinite(territory.areaM2) && territory.areaM2 > 0) {
    return territory.areaM2;
  }
  return geometryAreaM2(territory.geometry);
}

/**
 * 计算结算计划：不修改 store。返回所有需要删除/更新的旧领地、新领地、
 * 账本和通知。95% 整块划转与 100 m² 碎片规则在这里落实。
 */
export function planSettlement({ store, user, session, geometry, areaM2, nowIso }) {
  const sport = session.sport;
  const cfg = sportConfig(sport);
  const before = store.layerArea(user.id, sport);

  const victimChanges = [];
  const ledger = [];
  const notifications = [];
  const transferredGeometries = [];
  let gainedFromOthersM2 = 0;
  let transferredWholeCount = 0;

  const newBox = bboxOfGeometry(geometry);
  const otherTerritories = store.territoriesForSport(sport)
    .filter((territory) => territory.userId !== user.id);

  for (const territory of otherTerritories) {
    const oldBox = bboxOfGeometry(territory.geometry);
    // 先用包围盒排除远离的领地，避免对每块都做昂贵的多边形求交。
    if (!bboxIntersects(oldBox, newBox)) {
      continue;
    }
    const oldArea = territoryArea(territory);
    const overlapArea = intersectionAreaM2(territory.geometry, geometry);
    if (overlapArea <= EPS) {
      continue;
    }
    const ratio = oldArea > 0 ? overlapArea / oldArea : 0;

    if (ratio >= TRACK_POLICY.WHOLE_TRANSFER_RATIO) {
      // 95% 及以上：整块划给当前用户，原记录删除，边缘误差一并带走。
      gainedFromOthersM2 += oldArea;
      transferredWholeCount += 1;
      transferredGeometries.push(territory.geometry);
      victimChanges.push({ id: territory.id, action: 'delete' });
      ledger.push({
        userId: territory.userId,
        sport,
        event: 'whole_lost',
        areaM2: oldArea,
        counterPartyUserId: user.id,
        sessionId: session.id
      });
      notifications.push({
        userId: territory.userId,
        sport,
        event: 'whole_lost',
        areaM2: oldArea,
        counterPartyUserId: user.id,
        territoryId: territory.id,
        bbox: oldBox
      });
      continue;
    }

    // 部分失去：T − G，剩余组件逐个检查 100 m² 碎片下限。
    const remainder = differenceGeometries(territory.geometry, geometry);
    const components = splitPolygonComponents(remainder);
    const keptComponents = components.filter(
      (component) => geometryAreaM2(component) >= TRACK_POLICY.FRAGMENT_MIN_M2
    );
    const keptGeometry = keptComponents.length === 0
      ? emptyMultiPolygon()
      : cleanMultiPolygon({
        type: 'MultiPolygon',
        coordinates: keptComponents.flatMap((component) => component.coordinates)
      });
    const keptArea = geometryAreaM2(keptGeometry);
    const lostArea = Math.max(0, oldArea - keptArea);
    gainedFromOthersM2 += overlapArea;

    if (keptArea <= EPS) {
      victimChanges.push({ id: territory.id, action: 'delete' });
      ledger.push({
        userId: territory.userId,
        sport,
        event: 'whole_lost',
        areaM2: lostArea,
        counterPartyUserId: user.id,
        sessionId: session.id
      });
      notifications.push({
        userId: territory.userId,
        sport,
        event: 'whole_lost',
        areaM2: lostArea,
        counterPartyUserId: user.id,
        territoryId: territory.id,
        bbox: oldBox
      });
    } else {
      victimChanges.push({
        id: territory.id,
        action: 'update',
        geometry: keptGeometry,
        areaM2: keptArea,
        updatedAt: nowIso
      });
      ledger.push({
        userId: territory.userId,
        sport,
        event: 'partial_lost',
        areaM2: lostArea,
        counterPartyUserId: user.id,
        sessionId: session.id
      });
      notifications.push({
        userId: territory.userId,
        sport,
        event: 'partial_lost',
        areaM2: lostArea,
        counterPartyUserId: user.id,
        territoryId: territory.id,
        bbox: oldBox
      });
    }
  }

  // 自己在该层的领地：与 G 相交，或边界相距 3 m 内，参与并集。
  const ownTerritories = store.territoriesForUser(user.id, sport);
  const ownIncluded = [];
  for (const territory of ownTerritories) {
    if (intersectionAreaM2(territory.geometry, geometry) > EPS) {
      ownIncluded.push(territory);
      continue;
    }
    if (geometryBoundaryDistanceM(territory.geometry, geometry) <= TRACK_POLICY.MERGE_DISTANCE_M) {
      ownIncluded.push(territory);
    }
  }

  const ownArea = ownIncluded.reduce((sum, territory) => sum + territoryArea(territory), 0);
  const merged = unionGeometries([
    geometry,
    ...transferredGeometries,
    ...ownIncluded.map((territory) => territory.geometry)
  ]);

  // 先简化，再补 3 m 合并缝。顺序不能反：5 m 的简化容差会把 0.7 m 宽的
  // 连接带抹掉，反而把两块地之间的缝隙算成面积。
  let finalGeometry = simplifyGeometry(merged, TRACK_POLICY.SIMPLIFY_TOLERANCE_M);
  if (geometryAreaM2(finalGeometry) <= EPS) {
    finalGeometry = merged;
  }

  // polygon-clipping 不会自动抹平 3 m 内的缝隙；补一条细连接带让“合并成一块”
  // 在几何上也成立。只在存在自有领地参与合并时做，最多补 4 次。
  if (ownIncluded.length > 0 && finalGeometry.coordinates.length > 1) {
    for (let guard = 0; guard < 4 && finalGeometry.coordinates.length > 1; guard++) {
      const components = splitPolygonComponents(finalGeometry);
      let best = null;
      for (let i = 0; i < components.length; i++) {
        for (let j = i + 1; j < components.length; j++) {
          const pair = closestBoundaryPair(components[i], components[j]);
          if (pair && pair.distanceM <= TRACK_POLICY.MERGE_DISTANCE_M &&
            (best === null || pair.distanceM < best.distanceM)) {
            best = pair;
          }
        }
      }
      if (best === null) {
        break;
      }
      const bridge = bridgePolygon(best.a, best.b);
      if (bridge === null) {
        break;
      }
      finalGeometry = unionGeometries([finalGeometry, bridge]);
    }
  }

  const mergedArea = geometryAreaM2(finalGeometry);
  if (mergedArea <= EPS) {
    throw new Error('结算后的领地几何为空');
  }

  const after = before - ownArea + mergedArea;
  const netGainM2 = Math.max(0, after - before);

  ledger.push({
    userId: user.id,
    sport,
    event: 'gain',
    areaM2,
    counterPartyUserId: null,
    sessionId: session.id
  });
  if (ownArea > 0) {
    ledger.push({
      userId: user.id,
      sport,
      event: 'merge',
      areaM2: ownArea,
      counterPartyUserId: null,
      sessionId: session.id
    });
  }

  return {
    sport,
    victimChanges,
    ownDeleteIds: ownIncluded.map((territory) => territory.id),
    newTerritory: {
      userId: user.id,
      sport,
      geometry: finalGeometry,
      areaM2: mergedArea,
      acquiredAt: nowIso,
      updatedAt: nowIso
    },
    ledger,
    notifications,
    netGainM2,
    gainedFromOthersM2,
    transferredWholeCount,
    layerTotalM2: Math.max(0, after),
    acquiredAreaM2: areaM2,
    maxAreaM2: cfg.maxAreaM2
  };
}

function applyPlan(store, plan) {
  for (const change of plan.victimChanges) {
    if (change.action === 'delete') {
      store.deleteTerritory(change.id);
    } else {
      store.updateTerritory(change.id, {
        geometry: change.geometry,
        areaM2: change.areaM2,
        updatedAt: change.updatedAt
      });
    }
  }
  for (const id of plan.ownDeleteIds) {
    store.deleteTerritory(id);
  }
  store.addTerritory(plan.newTerritory);
  for (const entry of plan.ledger) {
    store.addLedger(entry);
  }
  for (const item of plan.notifications) {
    store.addNotification(item);
  }
}

export function buildFinishResponse(session, finish) {
  return {
    session: sessionSummary(session),
    result: finish.result,
    grantedAreaM2: round(finish.grantedAreaM2 ?? 0),
    netGainM2: round(finish.netGainM2 ?? 0),
    gainedFromOthersM2: round(finish.gainedFromOthersM2 ?? 0),
    transferredWholeCount: finish.transferredWholeCount ?? 0,
    layerTotalM2: round(finish.layerTotalM2 ?? 0),
    geometry: finish.geometry ? JSON.parse(JSON.stringify(finish.geometry)) : null,
    reason: finish.reason ?? null
  };
}

/**
 * 结束并结算一次运动。调用方必须已经用运动层级的锁包住本函数。
 * 重复 finish 直接返回第一次保存的结果，不重复发放。
 */
export async function finishSession({ store, user, sessionId, body = {}, now = new Date() }) {
  const session = store.getSession(sessionId);
  if (!session) {
    throw new ApiError(404, 'NOT_FOUND', '运动会话不存在');
  }
  if (session.userId !== user.id) {
    throw new ApiError(403, 'FORBIDDEN', '只能结束自己的运动');
  }
  if (session.status === 'finished' && session.finish) {
    return buildFinishResponse(session, session.finish);
  }
  if (session.status === 'finished') {
    // 极端情况下旧快照只有 finished、没有结果：不重复发放，按拒绝返回。
    session.finish = {
      result: RESULTS.REJECTED,
      grantedAreaM2: 0,
      netGainM2: 0,
      gainedFromOthersM2: 0,
      transferredWholeCount: 0,
      layerTotalM2: store.layerArea(user.id, session.sport),
      geometry: null,
      reason: rejectReason(RESULTS.REJECTED, session.sport)
    };
    session.result = RESULTS.REJECTED;
    session.reason = session.finish.reason;
    await store.save();
    return buildFinishResponse(session, session.finish);
  }

  const nowIso = now.toISOString();
  if (body.points !== undefined) {
    const points = Array.isArray(body.points) ? body.points : null;
    if (points === null) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'points 必须是数组');
    }
    if (points.length > 0) {
      const first = points[0];
      if (!first || typeof first !== 'object' || Array.isArray(first)) {
        throw new ApiError(400, 'INVALID_ARGUMENT', 'points[0] 必须是轨迹点对象');
      }
      const startSeq = Number.isInteger(first.seq) ? first.seq : session.points.length;
      appendPointBatch(session, { startSeq, points });
    }
  }

  let endedAt = nowIso;
  if (body.endedAt !== undefined && body.endedAt !== null) {
    if (typeof body.endedAt !== 'string' || !Number.isFinite(Date.parse(body.endedAt))) {
      throw new ApiError(400, 'INVALID_ARGUMENT', 'endedAt 必须是 ISO 8601 字符串');
    }
    endedAt = new Date(Date.parse(body.endedAt)).toISOString();
  }

  if (session.pausedAt) {
    const endMs = now.getTime();
    const startMs = Date.parse(session.pausedAt);
    const pausedMs = Math.max(0, endMs - startMs);
    session.pausedTotalMs += pausedMs;
    session.pauses = Array.isArray(session.pauses) ? session.pauses : [];
    session.pauses.push({ startMs, endMs });
    session.pausedAt = null;
  }

  const stats = computeTrackStats(session.points, {
    startedAt: session.startedAt,
    endedAt,
    pausedTotalMs: session.pausedTotalMs,
    pauseIntervals: session.pauses ?? []
  });
  session.endedAt = endedAt;
  session.distanceM = stats.distanceM;
  session.durationS = stats.durationS;
  session.movingDurationS = stats.movingDurationS;

  const cfg = sportConfig(session.sport);
  let result;
  let reason = null;
  let closure = null;
  let speed = null;

  if (stats.durationS < TRACK_POLICY.MIN_DURATION_S) {
    result = RESULTS.TOO_SHORT;
  } else {
    closure = extractClosure(session.points, session.sport);
    if (closure.areaM2 <= 0 || closure.geometry.coordinates.length === 0) {
      result = RESULTS.OPEN;
    } else {
      speed = checkSpeed(session.points, session.sport);
      if (!speed.ok) {
        result = RESULTS.SPEED;
      } else if (closure.areaM2 > cfg.maxAreaM2) {
        result = RESULTS.TOO_BIG;
      } else if (closure.areaM2 < cfg.minAreaM2) {
        result = RESULTS.TOO_SMALL;
      } else {
        result = RESULTS.GRANTED;
      }
    }
  }

  if (result !== RESULTS.GRANTED) {
    reason = rejectReason(result, session.sport);
    session.status = 'finished';
    session.result = result;
    session.reason = reason;
    session.grantedAreaM2 = 0;
    session.netGainM2 = 0;
    session.gainedFromOthersM2 = 0;
    session.finish = {
      result,
      grantedAreaM2: 0,
      netGainM2: 0,
      gainedFromOthersM2: 0,
      transferredWholeCount: 0,
      layerTotalM2: store.layerArea(user.id, session.sport),
      geometry: null,
      reason
    };
    await store.save();
    return buildFinishResponse(session, session.finish);
  }

  const plan = planSettlement({
    store,
    user,
    session,
    geometry: closure.geometry,
    areaM2: closure.areaM2,
    nowIso
  });
  applyPlan(store, plan);

  session.status = 'finished';
  session.result = RESULTS.GRANTED;
  session.reason = null;
  session.grantedAreaM2 = closure.areaM2;
  session.netGainM2 = plan.netGainM2;
  session.gainedFromOthersM2 = plan.gainedFromOthersM2;
  session.finish = {
    result: RESULTS.GRANTED,
    grantedAreaM2: closure.areaM2,
    netGainM2: plan.netGainM2,
    gainedFromOthersM2: plan.gainedFromOthersM2,
    transferredWholeCount: plan.transferredWholeCount,
    layerTotalM2: plan.layerTotalM2,
    geometry: closure.geometry,
    reason: null
  };
  await store.save();
  return buildFinishResponse(session, session.finish);
}
