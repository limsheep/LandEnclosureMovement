/**
 * 体验逻辑 · 几何与坐标
 *
 * 对应用例：CL-GEO-01 ~ CL-GEO-05、CL-COORD-01 ~ CL-COORD-02。
 * 客户端只做预览与绘制；这里验证预览用的距离、面积、bbox 与坐标转换。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTypeScriptRuntime, importCommon } from '../lib/client-logic.mjs';

assertTypeScriptRuntime();
const { Geo } = await importCommon('Geo');
const { Coord } = await importCommon('Coord');

const BASE_LAT = 30.28;
const BASE_LNG = 120.15;
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos(BASE_LAT * Math.PI / 180);

function toLngLat(xM, yM) {
  return [BASE_LNG + xM / M_PER_DEG_LNG, BASE_LAT + yM / M_PER_DEG_LAT];
}

test('CL-GEO-01 大圆距离与米制换算一致', () => {
  const oneDegree = Geo.distance(0, 0, 1, 0);
  assert.ok(Math.abs(oneDegree - 111194.9) < 1, `1 度纬度应约 111195 m，实际 ${oneDegree}`);
  const hundredMeters = Geo.distance(BASE_LAT, BASE_LNG, BASE_LAT + 100 / M_PER_DEG_LAT, BASE_LNG);
  assert.ok(Math.abs(hundredMeters - 100) < 0.5, `100 m 实测 ${hundredMeters}`);
});

test('CL-GEO-02 环面积：200 m × 150 m 约 30000 m²', () => {
  const ring = [
    toLngLat(0, 0),
    toLngLat(200, 0),
    toLngLat(200, 150),
    toLngLat(0, 150)
  ];
  const area = Geo.ringAreaM2(ring);
  assert.ok(Math.abs(area - 30000) < 300, `面积 ${area} 应接近 30000`);
  assert.equal(Geo.ringAreaM2([toLngLat(0, 0), toLngLat(1, 0)]), 0);
});

test('CL-GEO-03 点是否在环内（射线法）', () => {
  const ring = [
    toLngLat(0, 0),
    toLngLat(100, 0),
    toLngLat(100, 100),
    toLngLat(0, 100)
  ];
  const [insideLng, insideLat] = toLngLat(50, 50);
  const [outsideLng, outsideLat] = toLngLat(150, 50);
  assert.equal(Geo.pointInRing(insideLng, insideLat, ring), true);
  assert.equal(Geo.pointInRing(outsideLng, outsideLat, ring), false);
});

test('CL-GEO-04 几何 bbox 覆盖全部多边形', () => {
  const geometry = {
    type: 'MultiPolygon',
    coordinates: [
      [[toLngLat(0, 0), toLngLat(100, 0), toLngLat(100, 100), toLngLat(0, 100)]],
      [[toLngLat(200, 200), toLngLat(300, 200), toLngLat(300, 300), toLngLat(200, 300)]]
    ]
  };
  const box = Geo.bboxOfGeometry(geometry);
  const expected = [toLngLat(0, 0), toLngLat(300, 300)];
  assert.ok(Math.abs(box[0] - expected[0][0]) < 1e-9);
  assert.ok(Math.abs(box[1] - expected[0][1]) < 1e-9);
  assert.ok(Math.abs(box[2] - expected[1][0]) < 1e-9);
  assert.ok(Math.abs(box[3] - expected[1][1]) < 1e-9);
});

test('CL-GEO-05 轨迹简化保留形状并限制顶点数', () => {
  // 每边 40 个点的正方形（161 个顶点），简化后应只剩角点附近。
  const ring = [];
  const corners = [[0, 0], [200, 0], [200, 150], [0, 150]];
  for (let edge = 0; edge < 4; edge++) {
    const [ax, ay] = corners[edge];
    const [bx, by] = corners[(edge + 1) % 4];
    const steps = 40;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      ring.push(toLngLat(ax + (bx - ax) * t, ay + (by - ay) * t));
    }
  }
  const simplified = Geo.simplifyRing(ring, 2, 120);
  assert.ok(simplified.length >= 3);
  assert.ok(simplified.length <= 20, `简化后顶点 ${simplified.length} 应明显减少`);
  const area = Geo.ringAreaM2(simplified);
  assert.ok(Math.abs(area - 30000) < 1500, `简化后面积 ${area} 应接近 30000`);
});

test('CL-COORD-01 WGS84 → GCJ-02 只在中国境内偏移', () => {
  const [lat, lng] = Coord.wgs84ToGcj02(BASE_LAT, BASE_LNG);
  const offset = Geo.distance(BASE_LAT, BASE_LNG, lat, lng);
  assert.ok(offset > 50 && offset < 1000, `杭州偏移应在 50–1000 m，实际 ${offset}`);
  const [londonLat, londonLng] = Coord.wgs84ToGcj02(51.5074, -0.1278);
  assert.equal(londonLat, 51.5074);
  assert.equal(londonLng, -0.1278);
  assert.equal(Coord.outOfChina(51.5074, -0.1278), true);
  assert.equal(Coord.outOfChina(BASE_LAT, BASE_LNG), false);
});

test('CL-COORD-02 GCJ-02 → WGS84 往返误差在 5 m 内', () => {
  const [gcjLat, gcjLng] = Coord.wgs84ToGcj02(BASE_LAT, BASE_LNG);
  const [backLat, backLng] = Coord.gcj02ToWgs84(gcjLat, gcjLng);
  const error = Geo.distance(BASE_LAT, BASE_LNG, backLat, backLng);
  assert.ok(error < 5, `往返误差 ${error} m`);
});
