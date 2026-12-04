/** 自然周（Asia/Shanghai，周一 00:00 起）与每日上限。 */
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function shanghaiDate(date) {
  return new Date(date.getTime() + SHANGHAI_OFFSET_MS);
}

export function seasonWindow(date = new Date()) {
  const local = shanghaiDate(date);
  const day = local.getUTCDay();
  const daysFromMonday = (day + 6) % 7;
  const mondayLocal = new Date(Date.UTC(
    local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysFromMonday));
  const start = new Date(mondayLocal.getTime() - SHANGHAI_OFFSET_MS);
  const end = new Date(start.getTime() + 7 * DAY_MS);
  return {
    weekId: mondayLocal.toISOString().slice(0, 10),
    dayKey: local.toISOString().slice(0, 10),
    startAt: start.toISOString(),
    endAt: end.toISOString()
  };
}

export function seasonSettlementPoints({ areaM2, netGainM2, gainedFromOthersM2, transferredWholeCount }) {
  if (netGainM2 < 50 && gainedFromOthersM2 < 50) {
    return 0;
  }
  const grant = Math.min(30, 10 + Math.floor(Math.max(0, areaM2) / 2000));
  const transfer = Math.min(45, Math.max(0, transferredWholeCount) * 15);
  return grant + transfer;
}
