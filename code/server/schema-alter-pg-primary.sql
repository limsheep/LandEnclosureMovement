-- 2.0 PG 主写：补齐 JSON 快照里有、但早期 schema 没落的列
-- 适用：已经跑过 schema.sql 的库（新库直接跑 schema.sql 即可）
-- 幂等：全部使用 ADD COLUMN IF NOT EXISTS

ALTER TABLE users ADD COLUMN IF NOT EXISTS open_id text;

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at timestamptz;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS paused_total_ms double precision NOT NULL DEFAULT 0;

ALTER TABLE ledger ADD COLUMN IF NOT EXISTS counter_party_nickname text;

ALTER TABLE feedback ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 回填：老数据的会话创建时间用开始时间兜底
UPDATE sessions SET created_at = started_at WHERE created_at IS NULL;

-- 反馈保留在管理员历史里：账号注销后仍要能看，去掉对 users 的外键级联
ALTER TABLE feedback DROP CONSTRAINT IF EXISTS feedback_user_id_fkey;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS geometry jsonb;
