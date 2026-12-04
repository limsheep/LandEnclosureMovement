/**
 * PRD 2.0 P0 性能冒烟：2,000 点结算 p90。
 * 用法：node scripts/bench-settle.mjs [runs]
 * 说明：使用测试服务器/内存快照，不触碰生产数据。
 */
import { performance } from 'node:perf_hooks';
import { startTestServer, devLogin, runSession, loopPoints } from '../test/helpers.js';

const runs = Math.max(3, Number(process.argv[2] ?? 10));
const points = loopPoints(
  { width: 500, height: 500, spacing: 1 },
  { speed: 0 }
);

const env = await startTestServer();
const times = [];
try {
  for (let i = 0; i < runs; i += 1) {
    const auth = await devLogin(env.api, `perf-${i}`);
    const started = performance.now();
    const result = await runSession(env.api, auth.token, 'run', points);
    times.push(performance.now() - started);
    if (result.finish.result !== 'granted') {
      throw new Error(`run ${i} result=${result.finish.result}`);
    }
  }
} finally {
  await env.close();
}

times.sort((a, b) => a - b);
const pick = (q) => times[Math.min(times.length - 1, Math.floor(times.length * q))];
console.log(JSON.stringify({
  points: points.length,
  runs,
  p50Ms: Number(pick(0.5).toFixed(1)),
  p90Ms: Number(pick(0.9).toFixed(1)),
  maxMs: Number(times[times.length - 1].toFixed(1)),
  passP90: pick(0.9) <= 1500
}, null, 2));
