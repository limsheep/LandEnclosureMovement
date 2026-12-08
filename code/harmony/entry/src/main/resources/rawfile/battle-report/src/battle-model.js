/**
 * 战报 DTO 归一化与纯展示计算。
 *
 * 这个文件不碰 DOM，方便 Node 单测；服务端返回的 territory 原样进来，
 * 这里只做格式化和外环提取，不重算面积。
 */

const EARTH_RADIUS_M = 6371008.8;

export function hashSerial(territoryId) {
  let hash = 2166136261;
  const text = String(territoryId ?? '');
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 997 + 1;
}

export function padSerial(serial) {
  return String(serial).padStart(3, '0');
}

/**
 * 战报号优先取 territoryId 里的编号段（T-0042-7A → 042）；
 * 没有编号段时退回稳定哈希，保证同一块地每次打开编号一致。
 */
export function deriveSerial(territoryId) {
  const text = String(territoryId ?? '');
  const match = text.match(/-(\d{2,4})(?:-|$)/);
  if (match) {
    const value = Number(match[1]) % 997;
    return value || 1;
  }
  return hashSerial(text);
}

/** API 的 geometry 是 MultiPolygon；取面积最大外环，且只取外环。 */
export function pickOuterRing(source) {
  if (!source) {
    return [];
  }
  if (Array.isArray(source)) {
    return removeDuplicateTail(source
      .filter((point) => Array.isArray(point) && point.length >= 2)
      .map((point) => [Number(point[0]), Number(point[1])])
      .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat)));
  }
  if (source.type === 'Polygon' && Array.isArray(source.coordinates)) {
    return pickOuterRing(source.coordinates[0]);
  }
  if (source.type === 'MultiPolygon' && Array.isArray(source.coordinates)) {
    let best = [];
    let bestArea = -1;
    for (const polygon of source.coordinates) {
      const ring = pickOuterRing(polygon?.[0]);
      if (ring.length < 3) {
        continue;
      }
      const area = Math.abs(ringArea(ring));
      if (area > bestArea) {
        best = ring;
        bestArea = area;
      }
    }
    return best;
  }
  return [];
}

function ringArea(ring) {
  let sum = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[(index + 1) % ring.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

export function computePerimeterM(ring) {
  if (!Array.isArray(ring) || ring.length < 3) {
    return null;
  }
  let total = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const [lng1, lat1] = ring[index];
    const [lng2, lat2] = ring[(index + 1) % ring.length];
    total += haversine(lng1, lat1, lng2, lat2);
  }
  return total;
}

function haversine(lng1, lat1, lng2, lat2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function formatAreaKm2(areaM2) {
  return (Number(areaM2 || 0) / 1_000_000).toFixed(2);
}

export function formatAreaExact(areaM2) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(
    Math.round(Number(areaM2 || 0))
  );
}

export function formatPerimeter(perimeterM) {
  if (!Number.isFinite(perimeterM) || perimeterM <= 0) {
    return '—';
  }
  return perimeterM >= 1000
    ? `${(perimeterM / 1000).toFixed(1)} km`
    : `${Math.round(perimeterM)} m`;
}

export function formatHeldDays(acquiredAt, now = new Date()) {
  const acquired = Date.parse(acquiredAt);
  if (!Number.isFinite(acquired)) {
    return 0;
  }
  return Math.max(0, Math.floor((now.getTime() - acquired) / 86_400_000));
}

export function formatDate(acquiredAt) {
  const date = new Date(acquiredAt);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

export function formatSport(sport, style = 'signal') {
  const map = {
    run: style === 'blueprint' ? 'RUN / 界址已确认' : 'RUN / SEALED',
    ride: style === 'blueprint' ? 'RIDE / 界址已确认' : 'RIDE / SEALED',
    walk: style === 'blueprint' ? 'WALK / 界址已确认' : 'WALK / SEALED'
  };
  return map[sport] ?? map.run;
}

export function sportName(sport) {
  return { run: '跑步', ride: '骑行', walk: '步行' }[sport] ?? '运动';
}

/** 只保留 1 位小数，展示近似坐标，不暴露精确位置。 */
export function approximateCoordinate(ring) {
  if (!Array.isArray(ring) || ring.length === 0) {
    return '—';
  }
  const sum = ring.reduce(
    (acc, [lng, lat]) => ({ lng: acc.lng + lng, lat: acc.lat + lat }),
    { lng: 0, lat: 0 }
  );
  const lat = sum.lat / ring.length;
  const lng = sum.lng / ring.length;
  return `${lat.toFixed(1)}° N / ${lng.toFixed(1)}° E`;
}

function normalizePoint(point) {
  if (Array.isArray(point) && point.length >= 2) {
    return [Number(point[0]), Number(point[1])];
  }
  if (point && typeof point === 'object') {
    return [Number(point.lng ?? point.lon), Number(point.lat)];
  }
  return null;
}

export function normalizeRing(ring) {
  if (!Array.isArray(ring)) {
    return [];
  }
  const points = ring.map(normalizePoint).filter(Boolean);
  return removeDuplicateTail(points);
}

function removeDuplicateTail(points) {
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) {
      points.pop();
    }
  }
  return points;
}

export function ringToSvg(ring, width = 320, height = 142, pad = 10) {
  const points = normalizeRing(ring);
  if (points.length < 3) {
    return { d: '', points: [], dots: [], center: null };
  }
  const lngs = points.map(([lng]) => lng);
  const lats = points.map(([, lat]) => lat);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const dx = Math.max(maxLng - minLng, 1e-9);
  const dy = Math.max(maxLat - minLat, 1e-9);
  const scale = Math.min((width - pad * 2) / dx, (height - pad * 2) / dy);
  const drawW = dx * scale;
  const drawH = dy * scale;
  const ox = (width - drawW) / 2;
  const oy = (height - drawH) / 2;
  const projected = points.map(([lng, lat]) => [
    ox + (lng - minLng) * scale,
    height - (oy + (lat - minLat) * scale)
  ]);
  const d = projected
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ') + ' Z';
  const center = projected.reduce(
    (acc, [x, y]) => ({ x: acc.x + x / projected.length, y: acc.y + y / projected.length }),
    { x: 0, y: 0 }
  );
  const dotIndexes = [...new Set([
    0,
    Math.floor(projected.length / 3),
    Math.floor((projected.length * 2) / 3)
  ])];
  const dots = dotIndexes.map((index) => projected[index]);
  return { d, points: projected, dots, center };
}

export function normalizeBattle(raw, now = new Date()) {
  const territory = raw?.territory ?? raw ?? {};
  const ring = normalizeRing(
    territory.ring ?? territory.outerRing ?? pickOuterRing(territory.geometry)
  );
  const id = String(territory.id ?? territory.territoryId ?? 'unknown');
  const owner = territory.owner ?? {};
  const sport = ['run', 'ride', 'walk'].includes(territory.sport) ? territory.sport : 'run';
  const areaM2 = Number(territory.areaM2 ?? 0);
  const acquiredAt = territory.acquiredAt ?? new Date().toISOString();
  const serial = padSerial(deriveSerial(id));
  const shortCode = String(owner.shortCode ?? '').trim();
  const code = `T-${serial.padStart(4, '0')}-${shortCode.slice(0, 2).toUpperCase() || 'NG'}`;

  return {
    id,
    name: String(territory.name || '未命名领地'),
    emblem: String(territory.emblem || '图'),
    sport,
    sportName: sportName(sport),
    owner: {
      nickname: String(owner.nickname || '匿名跑者'),
      shortCode
    },
    areaM2,
    areaKm2: formatAreaKm2(areaM2),
    areaExact: formatAreaExact(areaM2),
    acquiredAt,
    revision: Number(territory.revision ?? 1),
    heldDays: formatHeldDays(acquiredAt, now),
    dateText: formatDate(acquiredAt),
    ring,
    perimeterM: computePerimeterM(ring),
    perimeterText: formatPerimeter(computePerimeterM(ring)),
    coordinateText: approximateCoordinate(ring),
    serial,
    code,
    ghost: serial.slice(-2),
    hasRing: ring.length >= 3,
    hasMapImage: Boolean(territory.map?.imageUrl),
    mapImageUrl: territory.map?.imageUrl ?? null
  };
}
