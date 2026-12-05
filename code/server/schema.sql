-- 圈地运动 2.0 P0 · PostgreSQL 16 + PostGIS 3.4 schema
-- 仅建立结构；JSON 快照迁移由 scripts/migrate-pg.mjs 负责。

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  nickname text NOT NULL,
  short_code text NOT NULL UNIQUE,
  avatar_url text,
  open_id text,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS tokens (
  token text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS tokens_user_idx ON tokens (user_id);

CREATE TABLE IF NOT EXISTS territories (
  id text PRIMARY KEY,
  lineage_id text NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport text NOT NULL CHECK (sport IN ('run', 'ride', 'walk')),
  name text NOT NULL DEFAULT '',
  emblem text NOT NULL DEFAULT '',
  area_m2 double precision NOT NULL,
  geom geography(MultiPolygon, 4326) NOT NULL,
  acquired_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  lineage_events jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS territories_geom_gix ON territories USING GIST (geom);
CREATE INDEX IF NOT EXISTS territories_user_sport_idx ON territories (user_id, sport);
CREATE INDEX IF NOT EXISTS territories_bbox_idx ON territories USING GIST (geom);

CREATE TABLE IF NOT EXISTS districts (
  adcode text PRIMARY KEY,
  city text NOT NULL,
  name text NOT NULL,
  geom geography(MultiPolygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS districts_geom_gix ON districts USING GIST (geom);
CREATE INDEX IF NOT EXISTS districts_city_idx ON districts (city);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport text NOT NULL CHECK (sport IN ('run', 'ride', 'walk')),
  status text NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  distance_m double precision NOT NULL DEFAULT 0,
  duration_s double precision NOT NULL DEFAULT 0,
  moving_duration_s double precision NOT NULL DEFAULT 0,
  result text,
  net_gain_m2 double precision NOT NULL DEFAULT 0,
  gained_from_others_m2 double precision NOT NULL DEFAULT 0,
  granted_area_m2 double precision NOT NULL DEFAULT 0,
  reason text,
  points jsonb NOT NULL DEFAULT '[]'::jsonb,
  finish jsonb,
  paused_at timestamptz,
  pauses jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz,
  paused_total_ms double precision NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sessions_user_started_idx ON sessions (user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS ledger (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport text NOT NULL,
  event text NOT NULL,
  area_m2 double precision NOT NULL DEFAULT 0,
  counter_party_user_id text,
  counter_party_nickname text,
  session_id text,
  occurred_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_user_sport_idx ON ledger (user_id, sport, occurred_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport text NOT NULL,
  event text NOT NULL,
  area_m2 double precision NOT NULL DEFAULT 0,
  counter_party_user_id text,
  territory_id text,
  bbox jsonb,
  geometry jsonb,
  read boolean NOT NULL DEFAULT false,
  reclaimed boolean NOT NULL DEFAULT false,
  occurred_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS feedback (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nickname_snapshot text NOT NULL,
  type text NOT NULL,
  category text NOT NULL,
  content text NOT NULL,
  contact text,
  app_version text,
  version_code integer,
  platform text,
  device_model text,
  os_version text,
  log_text text,
  status text NOT NULL,
  reply text NOT NULL DEFAULT '',
  admin_note text NOT NULL DEFAULT '',
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_status_idx ON feedback (status, created_at DESC);

CREATE TABLE IF NOT EXISTS season_scores (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport text NOT NULL,
  week_id text NOT NULL,
  points integer NOT NULL DEFAULT 0,
  daily_points integer NOT NULL DEFAULT 0,
  day_key text NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, sport, week_id)
);
CREATE INDEX IF NOT EXISTS season_scores_week_idx ON season_scores (week_id, sport, points DESC);

CREATE TABLE IF NOT EXISTS season_reward_claims (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport text NOT NULL,
  week_id text NOT NULL,
  threshold integer NOT NULL,
  claimed_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, sport, week_id, threshold)
);

CREATE TABLE IF NOT EXISTS bounty_awards (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport text NOT NULL,
  day_key text NOT NULL,
  bounty_id text NOT NULL,
  awarded_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, sport, day_key, bounty_id)
);

CREATE TABLE IF NOT EXISTS changes (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sport text NOT NULL,
  type text NOT NULL,
  area_m2 double precision NOT NULL DEFAULT 0,
  bbox jsonb,
  at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS changes_sport_at_idx ON changes (sport, at DESC);
