-- PlayPulse 数据库结构。整段粘贴到 Supabase → SQL Editor → Run。
-- 可重复执行，不会删除任何已有数据。

create table if not exists public.snapshots (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.player_counts (
  appid int not null,
  ts timestamptz not null,
  players int not null,
  primary key (appid, ts)
);
create index if not exists player_counts_ts_idx on public.player_counts (ts);
create table if not exists public.player_daily (
  appid int not null,
  day date not null,
  avg_players int not null,
  peak int not null,
  low int not null,
  primary key (appid, day)
);
create table if not exists public.site_stats (
  ts timestamptz primary key,
  online int not null
);
create table if not exists public.price_history (
  appid int not null,
  cc text not null default 'CN',
  ts timestamptz not null,
  price int not null,
  discount int not null default 0,
  primary key (appid, cc, ts)
);
create table if not exists public.sync_runs (
  id bigint generated always as identity primary key,
  job text not null,
  ok boolean not null,
  rows int not null default 0,
  message text,
  started_at timestamptz,
  finished_at timestamptz not null default now()
);
create table if not exists public.user_data (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_data_size check (pg_column_size(data) < 200000)
);
create table if not exists public.track_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  appid int not null check (appid > 0),
  created_at timestamptz not null default now(),
  unique (user_id, appid)
);

-- 行级安全
alter table public.snapshots enable row level security;
alter table public.player_counts enable row level security;
alter table public.player_daily enable row level security;
alter table public.site_stats enable row level security;
alter table public.price_history enable row level security;
alter table public.sync_runs enable row level security;
alter table public.user_data enable row level security;
alter table public.track_requests enable row level security;

do $$
declare t text;
begin
  foreach t in array array['snapshots','player_counts','player_daily','site_stats','price_history','sync_runs'] loop
    execute format('drop policy if exists "public read" on public.%I', t);
    execute format('create policy "public read" on public.%I for select to anon, authenticated using (true)', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

revoke all on public.user_data from anon, authenticated;
grant select, insert, update, delete on public.user_data to authenticated;
grant all on public.user_data to service_role;
drop policy if exists "own data" on public.user_data;
create policy "own data" on public.user_data for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 每人每天最多 5 个追踪请求
create or replace function public.track_quota_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 5 from public.track_requests
  where user_id = auth.uid() and created_at > now() - interval '1 day';
$$;
revoke execute on function public.track_quota_ok() from public, anon;
grant execute on function public.track_quota_ok() to authenticated;

revoke all on public.track_requests from anon, authenticated;
grant select on public.track_requests to authenticated;
grant insert (appid) on public.track_requests to authenticated;
grant all on public.track_requests to service_role;
drop policy if exists "own requests read" on public.track_requests;
create policy "own requests read" on public.track_requests for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "own requests insert" on public.track_requests;
create policy "own requests insert" on public.track_requests for insert to authenticated
  with check ((select auth.uid()) = user_id and public.track_quota_ok());

-- 在线曲线：服务端降采样到约 300 个点，超过 30 天用日汇总
create or replace function public.get_online_series(p_appid int, p_hours int)
returns table (ts timestamptz, players int)
language sql stable security invoker set search_path = '' as $$
  with cfg as (select greatest(1800, least(p_hours, 87600) * 3600 / 300) as b,
                      now() - make_interval(hours => least(p_hours, 87600)) as since)
  select to_timestamp(floor(extract(epoch from x.ts) / cfg.b) * cfg.b), round(avg(x.players))::int
  from cfg, (
    select pc.ts, pc.players from public.player_counts pc where pc.appid = p_appid
    union all
    select pd.day::timestamptz, pd.avg_players from public.player_daily pd
    where pd.appid = p_appid and p_hours > 720
      and pd.day < coalesce((select min(ts)::date from public.player_counts where appid = p_appid), current_date)
  ) x
  where x.ts >= cfg.since
  group by 1 order by 1;
$$;

-- 星期 × 小时活跃热力图（北京时间）
create or replace function public.get_weekhour(p_appid int)
returns table (dow int, hour int, players int)
language sql stable security invoker set search_path = '' as $$
  select extract(dow from ts at time zone 'Asia/Shanghai')::int,
         extract(hour from ts at time zone 'Asia/Shanghai')::int,
         round(avg(players))::int
  from public.player_counts where appid = p_appid
  group by 1, 2;
$$;
grant execute on function public.get_online_series(int, int), public.get_weekhour(int) to anon, authenticated;

-- 汇总与清理：原始数据保留 30 天（由采集器每天调用）
create or replace function public.rollup_players() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.player_daily (appid, day, avg_players, peak, low)
  select appid, (ts at time zone 'UTC')::date, round(avg(players))::int, max(players), min(players)
  from public.player_counts
  where ts < date_trunc('day', now(), 'UTC')
  group by 1, 2
  on conflict (appid, day) do nothing;
  delete from public.player_counts where ts < date_trunc('day', now(), 'UTC') - interval '30 days';
  delete from public.site_stats where ts < now() - interval '90 days';
  delete from public.sync_runs where finished_at < now() - interval '30 days';
end $$;
revoke execute on function public.rollup_players() from public, anon, authenticated;
grant execute on function public.rollup_players() to service_role;

create or replace function public.db_size_bytes() returns bigint
language sql stable security definer set search_path = '' as $$
  select pg_database_size(current_database());
$$;
grant execute on function public.db_size_bytes() to anon, authenticated;

-- 实时推送全站在线
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'site_stats') then
    alter publication supabase_realtime add table public.site_stats;
  end if;
end $$;

notify pgrst, 'reload schema';
