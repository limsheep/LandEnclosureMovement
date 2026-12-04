/**
 * P0：跨进程结算锁。
 * 有 PG_URL 时用 PostgreSQL advisory lock；没有时退回调用方进程内锁。
 */
import pg from 'pg';

let pool = null;

function getPool() {
  if (typeof process.env.PG_URL !== 'string' || process.env.PG_URL.length === 0) {
    return null;
  }
  if (pool === null) {
    pool = new pg.Pool({ connectionString: process.env.PG_URL, max: 2 });
  }
  return pool;
}

export async function withPgAdvisoryLock(key, fn) {
  const clientPool = getPool();
  if (clientPool === null) {
    return fn();
  }
  const client = await clientPool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [key]);
    return await fn();
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', [key]);
    } catch (error) {
      // 锁随连接释放，不能让解锁失败覆盖结算结果。
    }
    client.release();
  }
}
