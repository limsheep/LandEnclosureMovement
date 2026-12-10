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
import { seasonSettlementPoints, seasonWindow } from './season.js';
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
export function planSettlement({ store, user, session, geometry, areaM2, nowIso,
  deadlineMs = null }) {
  const sport = session.sport;
  const cfg = sportConfig(sport);
  const before = store.layerArea(user.id, sport);

  const victimChanges = [];
  const changes = [];
  const ledger = [];
  const notifications = [];
  const transferredGeometries = [];
  const wholeTransferred = [];
  let gainedFromOthersM2 = 0;
  let transferredWholeCount = 0;

  const ensureWithinDeadline = () => {
    if (deadlineMs !== null && Date.now() > deadlineMs) {
      throw new ApiError(504, 'SETTLE_TIMEOUT', '结算超时，记录已保留，请重试');
    }
  };

  const newBox = bboxOfGeometry(geometry);
  const otherTerritories = store.territoriesForSport(sport)
    .filter((territory) => territory.userId !== user.id);

  for (const territory of otherTerritories) {
    ensureWithinDeadline();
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
      // D9：整块划转先不删除；等选出存续领地后，再决定是改主还是并入。
      wholeTransferred.push(territory);
      changes.push({
        userId: territory.userId,
        type: 'lost',
        areaM2: oldArea,
        bbox: oldBox
      });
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
        bbox: oldBox,
        // 精确夺回判定用：整块划转也保留原几何
        geometry: territory.geometry
      });
      continue;
    }

    // 部分失去：T − G，剩余组件逐个检查 100 m² 碎片下限。
    const remainder = differenceGeometries(territory.geometry, geometry);
    const components = splitPolygonComponents(remainder);
    let keptComponents = components.filter(
      (component) => geometryAreaM2(component) >= TRACK_POLICY.FRAGMENT_MIN_M2
    );
    let keptGeometry = keptComponents.length === 0
      ? emptyMultiPolygon()
      : cleanMultiPolygon({
        type: 'MultiPolygon',
        coordinates: keptComponents.flatMap((component) => component.coordinates)
      });
    let keptArea = geometryAreaM2(keptGeometry);
    let lostArea = Math.max(0, oldArea - keptArea);
    // D8 守门：原主失去面积不得超过实际相交面积 +1%。若数值/差集误差
    // 造成多丢，保留差集的全部剩余组件（含 <1 m² 的组件），不允许静默清空。
    const maxAllowedLost = overlapArea * 1.01 + 1;
    if (lostArea > maxAllowedLost && components.length > 0) {
      keptComponents = components;
      keptGeometry = cleanMultiPolygon({
        type: 'MultiPolygon',
        coordinates: keptComponents.flatMap((component) => component.coordinates)
      });
      keptArea = geometryAreaM2(keptGeometry);
      lostArea = Math.max(0, oldArea - keptArea);
    }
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
        bbox: oldBox,
        // 精确夺回判定用：整块失去时保留原几何
        geometry: territory.geometry
      });
    } else {
      changes.push({
        userId: territory.userId,
        type: 'lost',
        areaM2: lostArea,
        bbox: oldBox
      });
      victimChanges.push({
        id: territory.id,
        action: 'update',
        geometry: keptGeometry,
        areaM2: keptArea,
        updatedAt: nowIso,
        // D9：部分失去不换 territoryId，revision 递增，供客户端乐观更新。
        revision: (territory.revision ?? 1) + 1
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
    ensureWithinDeadline();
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

  // D9：在“自己的领地 + 整块划转来的领地”中，选与 G 相交面积最大的存续。
  // 存续领地保留 id / lineageId / name / acquiredAt，revision+1；其余并入并写进编年史。
  const participants = ownIncluded.concat(wholeTransferred);
  let survivor = null;
  let bestIntersection = -1;
  for (const candidate of participants) {
    const inter = intersectionAreaM2(candidate.geometry, geometry);
    if (inter > bestIntersection) {
      bestIntersection = inter;
      survivor = candidate;
    }
  }
  const absorbed = survivor === null
    ? participants
    : participants.filter((candidate) => candidate.id !== survivor.id);
  const absorbedEvents = absorbed.map((candidate) => ({
    at: nowIso,
    type: 'absorbed',
    territoryId: candidate.id,
    lineageId: candidate.lineageId ?? candidate.id,
    userId: candidate.userId,
    areaM2: territoryArea(candidate)
  }));

  let survivorPlan = null;
  if (survivor !== null) {
    const events = Array.isArray(survivor.lineageEvents) ? survivor.lineageEvents.slice() : [];
    for (const candidate of wholeTransferred) {
      if (candidate.id === survivor.id) {
        events.push({
          at: nowIso,
          type: 'transferred',
          fromUserId: candidate.userId,
          toUserId: user.id,
          areaM2: territoryArea(candidate)
        });
      }
    }
    events.push(...absorbedEvents);
    survivorPlan = {
      id: survivor.id,
      userId: user.id,
      sport,
      geometry: finalGeometry,
      areaM2: mergedArea,
      acquiredAt: survivor.acquiredAt,
      updatedAt: nowIso,
      revision: (survivor.revision ?? 1) + 1,
      lineageEvents: events
    };
  }

  return {
    sport,
    victimChanges,
    changes,
    survivor: survivorPlan,
    deleteIds: absorbed.map((candidate) => candidate.id),
    newTerritory: survivorPlan === null ? {
      userId: user.id,
      sport,
      geometry: finalGeometry,
      areaM2: mergedArea,
      acquiredAt: nowIso,
      updatedAt: nowIso,
      lineageEvents: [{ at: nowIso, type: 'created', userId: user.id }]
    } : null,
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


/**
 * 失地被本次闭合圈覆盖的比例：优先用失地几何做真实求交，
 * 没有几何（老数据/部分失去）才退回 bbox 近似。
 */
export function lostCoverageRatio(lost, closureGeometry, closureBox) {
  const precise = lost === null || lost === undefined ? null : lost.geometry;
  if (precise !== null && precise !== undefined && precise.type === 'MultiPolygon') {
    const lostArea = geometryAreaM2(precise);
    if (lostArea > 0) {
      return intersectionAreaM2(precise, closureGeometry) / lostArea;
    }
  }
  const box = lost !== null && lost !== undefined &&
    Array.isArray(lost.bbox) && lost.bbox.length === 4 ? lost.bbox : null;
  if (box === null || !Array.isArray(closureBox) || closureBox.length !== 4) {
    return 0;
  }
  const width = Math.max(0, Math.min(closureBox[2], box[2]) - Math.max(closureBox[0], box[0]));
  const height = Math.max(0, Math.min(closureBox[3], box[3]) - Math.max(closureBox[1], box[1]));
  const lostArea = Math.max(1e-12, (box[2] - box[0]) * (box[3] - box[1]));
  return (width * height) / lostArea;
}

function applyPlan(store, plan) {
  let grantedTerritoryId = null;
  for (const change of plan.victimChanges) {
    if (change.action === 'delete') {
      store.deleteTerritory(change.id);
    } else {
      store.updateTerritory(change.id, {
        geometry: change.geometry,
        areaM2: change.areaM2,
        updatedAt: change.updatedAt,
        revision: change.revision
      });
    }
  }
  for (const id of plan.deleteIds) {
    store.deleteTerritory(id);
  }
  if (plan.survivor !== null && plan.survivor !== undefined) {
    store.updateTerritory(plan.survivor.id, {
      userId: plan.survivor.userId,
      geometry: plan.survivor.geometry,
      areaM2: plan.survivor.areaM2,
      updatedAt: plan.survivor.updatedAt,
      revision: plan.survivor.revision,
      lineageEvents: plan.survivor.lineageEvents
    });
    grantedTerritoryId = plan.survivor.id;
  } else {
    const created = store.addTerritory(plan.newTerritory);
    grantedTerritoryId = created !== null && created !== undefined ? created.id : null;
  }
  for (const entry of plan.ledger) {
    store.addLedger(entry);
  }
  for (const item of plan.notifications) {
    store.addNotification(item);
  }
  return grantedTerritoryId;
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
    territoryId: finish.territoryId ?? null,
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
  // PRD 2.0：结算硬上限 8s；超时在写库前抛出，记录保留可重试。
  const deadlineMs = Date.now() + 8 * 1000;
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

  if (session.points.length < 2) {
    // 一个点都凑不到两个：不是「时长太短」也不是「没合上」，是根本没拿到定位。
    // 只有一个点时时长恒为 0，落到时长分支会误报「时间太短」，所以这条要排在前面。
    result = RESULTS.REJECTED;
    reason = '这次没有记录到位置：定位没开或一直在原地';
  } else if (stats.durationS < TRACK_POLICY.MIN_DURATION_S) {
    result = RESULTS.TOO_SHORT;
  } else {
    closure = extractClosure(session.points, session.sport, deadlineMs);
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
    // 有的分支已经写了更具体的原因（例如「没记录到位置」），不要再覆盖掉。
    reason = reason ?? rejectReason(result, session.sport);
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

  if (deadlineMs !== null && Date.now() > deadlineMs) {
    throw new ApiError(504, 'SETTLE_TIMEOUT', '结算超时，记录已保留，请重试');
  }
  const plan = planSettlement({
    store,
    user,
    session,
    geometry: closure.geometry,
    areaM2: closure.areaM2,
    nowIso,
    deadlineMs
  });
  if (deadlineMs !== null && Date.now() > deadlineMs) {
    throw new ApiError(504, 'SETTLE_TIMEOUT', '结算超时，记录已保留，请重试');
  }
  const grantedTerritoryId = applyPlan(store, plan);
  store.addChange({
    userId: user.id,
    sport: session.sport,
    type: 'gained',
    areaM2: closure.areaM2,
    bbox: bboxOfGeometry(closure.geometry),
    at: nowIso
  });
  for (const change of plan.changes) {
    store.addChange({
      userId: change.userId,
      sport: session.sport,
      type: change.type,
      areaM2: change.areaM2,
      bbox: change.bbox,
      at: nowIso
    });
  }
  const season = seasonWindow(now);
  // 夺回：7 天内新圈与失地 bbox 相交 ≥50%，每次失地只记一次。
  const closureBox = bboxOfGeometry(closure.geometry);
  const lostItems = store.listNotifications(user.id, 500).filter((item) =>
    (item.event === 'whole_lost' || item.event === 'partial_lost') &&
    item.reclaimed !== true &&
    Date.parse(item.occurredAt) >= now.getTime() - 7 * 24 * 60 * 60 * 1000);
  for (const lost of lostItems) {
    // 有失地几何时按真实多边形求交，没有才退回 bbox 近似。
    
    if (lostCoverageRatio(lost, closure.geometry, closureBox) < 0.5) {
      continue;
    }
    lost.reclaimed = true;
    store.addSeasonPoints({
      userId: user.id,
      sport: session.sport,
      weekId: season.weekId,
      dayKey: season.dayKey,
      points: 20,
      updatedAt: nowIso
    });
    store.addLedger({
      userId: user.id,
      sport: session.sport,
      event: 'reclaim',
      areaM2: lost.areaM2 ?? 0,
      counterPartyUserId: lost.counterPartyUserId ?? null,
      sessionId: session.id
    });
    store.addNotification({
      userId: user.id,
      sport: session.sport,
      event: 'reclaim',
      areaM2: lost.areaM2 ?? 0,
      counterPartyUserId: lost.counterPartyUserId ?? null,
      territoryId: lost.territoryId ?? null,
      bbox: lost.bbox
    });
  }
  const seasonPoints = seasonSettlementPoints({
    areaM2: closure.areaM2,
    netGainM2: plan.netGainM2,
    gainedFromOthersM2: plan.gainedFromOthersM2,
    transferredWholeCount: plan.transferredWholeCount
  });
  store.addSeasonPoints({
    userId: user.id,
    sport: session.sport,
    weekId: season.weekId,
    dayKey: season.dayKey,
    points: seasonPoints,
    updatedAt: nowIso
  });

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
    territoryId: grantedTerritoryId,
    reason: null
  };
  await store.save();
  return buildFinishResponse(session, session.finish);
}
