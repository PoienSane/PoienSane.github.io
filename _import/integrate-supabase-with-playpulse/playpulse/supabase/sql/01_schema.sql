-- PlayPulse 01：表结构与权限（可重复执行，不删除任何已有数据）
-- 全部表以 pp_ 开头，不会影响你项目里的其他表。

create table if not exists public.pp_tracked (
  appid int primary key,
  priority int not null default 0,          -- 越大越优先采集
  added_at timestamptz not null default now(),
  checked_at timestamptz                    -- 价格/评价上次检查时间
);
create table if not exists public.pp_player_counts (
  appid int not null, ts timestamptz not null, players int not null,
  primary key (appid, ts)
);
create table if not exists public.pp_player_daily (
  appid int not null, day date not null, avg_players int not null, peak int not null, low int not null,
  primary key (appid, day)
);
create table if not exists public.pp_site_stats (
  ts timestamptz primary key, online int not null, ingame int not null
);
create table if not exists public.pp_price_history (   -- 仅价格变化时写入
  appid int not null, ts timestamptz not null default now(),
  price int not null, original int not null, discount int not null,
  primary key (appid, ts)
);
create table if not exists public.pp_review_daily (
  appid int not null, day date not null, total int not null, pct int not null,
  cn_total int not null default 0, cn_pct int not null default 0,
  primary key (appid, day)
);
create table if not exists public.pp_cache (
  key text primary key, data jsonb not null, fetched_at timestamptz not null default now()
);
create index if not exists pp_cache_time on public.pp_cache (fetched_at);
create table if not exists public.pp_runs (
  id bigint generated always as identity primary key,
  job text not null, ran_at timestamptz not null default now(),
  ok boolean not null, rows int not null default 0, error text
);

-- 用户私有数据
create table if not exists public.pp_watchlist (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  appid int not null, target_price int,
  created_at timestamptz not null default now(),
  primary key (user_id, appid)
);
create table if not exists public.pp_prefs (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null default '{}', updated_at timestamptz not null default now()
);

-- 权限：公开数据只读；写入只能由数据库内部任务完成
do $$
declare t text;
begin
  foreach t in array array['pp_tracked','pp_player_counts','pp_player_daily','pp_site_stats','pp_price_history','pp_review_daily','pp_runs','pp_cache'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('drop policy if exists "public read" on public.%I', t);
    if t <> 'pp_cache' then
      execute format('grant select on public.%I to anon, authenticated', t);
      execute format('create policy "public read" on public.%I for select to anon, authenticated using (true)', t);
    end if;
  end loop;
  foreach t in array array['pp_watchlist','pp_prefs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- 首页实时人数
do $$
begin
  alter publication supabase_realtime add table public.pp_site_stats;
exception when duplicate_object then null; when undefined_object then null;
end $$;

select '01 完成：表和权限已建立' as result;
