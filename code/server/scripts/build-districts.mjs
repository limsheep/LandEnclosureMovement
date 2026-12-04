/**
 * 从 DataV 公开行政区划 GeoJSON 生成 districts SQL。
 * 数据只用于城市归属判断；生成后由 psql 导入。
 */
import fs from 'node:fs';
import { CITIES } from '../src/city.js';

const BASE = 'https://geo.datav.aliyun.com/areas_v3/bound';
const OUT = process.argv[2] ?? '/tmp/districts.sql';
const wanted = new Map(CITIES.map((city) => [city.name, city]));

function norm(name) {
  return String(name ?? '').replace(/(市|地区|盟|自治州|州|特别行政区)$/u, '');
}

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} -> ${response.status}`);
  }
  return response.json();
}

const country = await loadJson(`${BASE}/100000_full.json`);
const cityCodes = new Map();
for (const feature of country.features) {
  const provinceName = norm(feature.properties?.name);
  if (wanted.has(provinceName)) {
    cityCodes.set(provinceName, String(feature.properties.adcode));
  }
}
for (const feature of country.features) {
  const provinceCode = String(feature.properties?.adcode ?? '');
  if (!provinceCode.endsWith('0000')) {
    continue;
  }
  let province;
  try {
    province = await loadJson(`${BASE}/${provinceCode}_full.json`);
  } catch (error) {
    console.warn('skip province', provinceCode, String(error.message));
    continue;
  }
  for (const item of province.features ?? []) {
    const name = norm(item.properties?.name);
    const adcode = String(item.properties?.adcode ?? '');
    if (wanted.has(name) && adcode.length === 6) {
      cityCodes.set(name, adcode);
    }
  }
}

const missing = [...wanted.keys()].filter((name) => !cityCodes.has(name));
if (missing.length > 0) {
  console.warn('missing cities', missing);
}

const lines = ['BEGIN;'];
let count = 0;
for (const [cityName, adcode] of cityCodes) {
  let data;
  try {
    data = await loadJson(`${BASE}/${adcode}_full.json`);
  } catch (error) {
    console.warn('fallback city boundary', cityName, adcode);
    try {
      const boundary = await loadJson(`${BASE}/${adcode}.json`);
      data = { features: boundary.features ?? [boundary] };
    } catch (fallbackError) {
      console.warn('skip city', cityName, adcode, String(fallbackError.message));
      continue;
    }
  }
  for (const feature of data.features ?? []) {
    const districtCode = String(feature.properties?.adcode ?? '');
    const districtName = feature.properties?.name ?? '';
    if (!districtCode || feature.geometry === null) {
      continue;
    }
    if (districtName === cityName && (data.features ?? []).length > 1) {
      continue;
    }
    const geometry = JSON.stringify(feature.geometry);
    const escaped = geometry.replace(/'/g, "''");
    lines.push(
      `INSERT INTO districts (adcode, city, name, geom) VALUES ('${districtCode}', '${cityName.replace(/'/g, "''")}', '${String(districtName).replace(/'/g, "''")}', ST_Multi(ST_SimplifyPreserveTopology(ST_GeomFromGeoJSON('${escaped}'), 0.003))::geography) ON CONFLICT (adcode) DO UPDATE SET city = EXCLUDED.city, name = EXCLUDED.name, geom = EXCLUDED.geom;`
    );
    count += 1;
  }
}
lines.push('COMMIT;');
fs.writeFileSync(OUT, lines.join('\n'), 'utf8');
console.log(JSON.stringify({ out: OUT, cities: cityCodes.size, districts: count, missing }, null, 2));
