-- WorldSeek only. This migration never alters public tables or other schemas.
-- It is idempotent and safe to run in an existing Supabase project.
CREATE SCHEMA IF NOT EXISTS "worldseek";

CREATE TABLE IF NOT EXISTS "worldseek"."games" (
  "id" text PRIMARY KEY NOT NULL,
  "player_id" integer NOT NULL,
  "kind" text NOT NULL,
  "mode_id" text NOT NULL,
  "rules" jsonb NOT NULL,
  "rounds" jsonb NOT NULL,
  "d_km" double precision NOT NULL,
  "engine" text NOT NULL,
  "total" integer DEFAULT 0 NOT NULL,
  "lives" integer DEFAULT 3 NOT NULL,
  "done" boolean DEFAULT false NOT NULL,
  "day" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS "worldseek"."guesses" (
  "game_id" text NOT NULL,
  "round" integer NOT NULL,
  "player_id" integer NOT NULL,
  "location_id" integer NOT NULL,
  "lat" double precision,
  "lon" double precision,
  "distance" double precision NOT NULL,
  "score" integer NOT NULL,
  "expected" double precision NOT NULL,
  "time_ms" integer NOT NULL,
  "detail" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "guesses_game_id_round_pk" PRIMARY KEY("game_id", "round")
);
CREATE TABLE IF NOT EXISTS "worldseek"."locations" (
  "id" serial PRIMARY KEY NOT NULL,
  "file" text NOT NULL,
  "pool" text NOT NULL,
  "lat" double precision NOT NULL,
  "lon" double precision NOT NULL,
  "cc" text NOT NULL,
  "country" text NOT NULL,
  "continent" text NOT NULL,
  "province" text NOT NULL,
  "county" text NOT NULL,
  "license" text NOT NULL,
  "author" text NOT NULL,
  "captured" text NOT NULL,
  "width" integer NOT NULL,
  "prev" jsonb NOT NULL,
  "next" jsonb NOT NULL,
  "difficulty" double precision DEFAULT 0 NOT NULL,
  "plays" integer DEFAULT 0 NOT NULL,
  "sum_score" double precision DEFAULT 0 NOT NULL,
  "sum_time" double precision DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'live' NOT NULL,
  "reviewed_at" timestamp with time zone
);
CREATE TABLE IF NOT EXISTS "worldseek"."memory" (
  "player_id" integer NOT NULL,
  "region" text NOT NULL,
  "stability" double precision NOT NULL,
  "reps" integer DEFAULT 1 NOT NULL,
  "hits" integer DEFAULT 0 NOT NULL,
  "last" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "memory_player_id_region_pk" PRIMARY KEY("player_id", "region")
);
CREATE TABLE IF NOT EXISTS "worldseek"."meta" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL
);
CREATE TABLE IF NOT EXISTS "worldseek"."players" (
  "id" serial PRIMARY KEY NOT NULL,
  "token" text NOT NULL,
  "name" text NOT NULL,
  "theta" double precision DEFAULT 0 NOT NULL,
  "answered" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS "worldseek"."reports" (
  "player_id" integer NOT NULL,
  "location_id" integer NOT NULL,
  "reason" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "reports_player_id_location_id_pk" PRIMARY KEY("player_id", "location_id")
);

CREATE INDEX IF NOT EXISTS "games_player_idx" ON "worldseek"."games" ("player_id", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "games_daily_uq" ON "worldseek"."games" ("player_id", "day");
CREATE INDEX IF NOT EXISTS "guesses_player_idx" ON "worldseek"."guesses" ("player_id", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "locations_file_uq" ON "worldseek"."locations" ("file");
CREATE INDEX IF NOT EXISTS "locations_pool_idx" ON "worldseek"."locations" ("pool", "status");
CREATE INDEX IF NOT EXISTS "locations_cc_idx" ON "worldseek"."locations" ("cc");
CREATE UNIQUE INDEX IF NOT EXISTS "players_token_uq" ON "worldseek"."players" ("token");

-- No anon/authenticated policies are created. The Edge Function uses the
-- service role only on the server; browser keys cannot read private truth.
ALTER TABLE "worldseek"."games" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "worldseek"."guesses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "worldseek"."locations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "worldseek"."memory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "worldseek"."meta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "worldseek"."players" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "worldseek"."reports" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SCHEMA "worldseek" FROM anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA "worldseek" FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "worldseek" FROM anon, authenticated;
GRANT USAGE ON SCHEMA "worldseek" TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA "worldseek" TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA "worldseek" TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA "worldseek" GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA "worldseek" GRANT ALL ON SEQUENCES TO service_role;
