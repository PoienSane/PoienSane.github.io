-- PlayPulse 06：全库持续爬取 + 分钟级新游发现 + 长尾在线采样 + 变动事件流
-- 前提：已执行过旧版 01~05（提供 pp_get / pp_tracked / pp_runs）。
-- 本文件可重复执行，不删除任何已有数据。在 Supabase → SQL Editor 整段粘贴运行。

do $$ begin
  if to_regprocedure('public.pp_get(text,integer)') is null or to_regclass('public.pp_tracked') is null then
    raise exception '请先执行旧版 01~05 SQL（缺少 pp_get / pp_tracked）';
  end if;
end $$;

-- 1) 全库目录 ------------------------------------------------------------
create table if not exists public.pp_catalog (
  appid int primary key,
  name text not null,
  release_ts bigint not null default 0,
  soon boolean not null default false,
  pct int not null default -1,
  total int not null default 0,
  cn_pct int not null default -1,
  cn_total int not null default 0,
  price int not null default -1,
  original int not null default 0,
  discount int not null default 0,
  discount_end bigint not null default 0,
  tags int[] not null default '{}',
  flags int not null default 0,
  header text not null default '',
  icon text not null default '',
  adult boolean not null default false,
  players int,
  players_at timestamptz,
  first_seen timestamptz,               -- 仅“首轮全量之后新出现”的游戏有值
  price_changed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists pp_catalog_first_seen on public.pp_catalog (first_seen desc) where first_seen is not null;
create index if not exists pp_catalog_price_changed on public.pp_catalog (price_changed_at desc) where price_changed_at is not null;
create index if not exists pp_catalog_players_at on public.pp_catalog (players_at asc nulls first, total desc);

create table if not exists public.pp_events (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  kind text not null,                   -- new / drop / released
  appid int not null,
  name text not null,
  header text not null default '',
  old_value int,
  new_value int
);
create index if not exists pp_events_ts on public.pp_events (ts desc);

create table if not exists public.pp_crawl_state (
  id int primary key default 1 check (id = 1),
  cursor int not null default 0,
  total int not null default 0,
  sweeps int not null default 0,
  last_run timestamptz,
  last_discover timestamptz
);
insert into public.pp_crawl_state (id) values (1) on conflict do nothing;

-- 2) 解析并写入一批商店条目 ------------------------------------------------
create or replace function public.pp_upsert_items(items jsonb, p_restricted boolean, p_log boolean)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with src as (
    select distinct on ((x->>'appid')::int)
      (x->>'appid')::int as appid,
      x->>'name' as name,
      coalesce(nullif((x->'release'->>'original_release_date')::bigint, 0), (x->'release'->>'steam_release_date')::bigint, 0) as release_ts,
      coalesce((x->'release'->>'is_coming_soon')::boolean, false) as soon,
      case when coalesce((x->'reviews'->'summary_filtered'->>'review_count')::int, 0) > 0
           then (x->'reviews'->'summary_filtered'->>'percent_positive')::int else -1 end as pct,
      coalesce((x->'reviews'->'summary_filtered'->>'review_count')::int, 0) as total,
      case when coalesce((x->'reviews'->'summary_language_specific'->>'review_count')::int, 0) > 0
           then (x->'reviews'->'summary_language_specific'->>'percent_positive')::int else -1 end as cn_pct,
      coalesce((x->'reviews'->'summary_language_specific'->>'review_count')::int, 0) as cn_total,
      coalesce((x->>'is_free')::boolean, false) as free,
      x->'best_purchase_option' as po,
      array(select jsonb_array_elements_text(coalesce(x->'tagids', '[]'::jsonb))::int limit 8) as tags,
      coalesce(x->'content_descriptorids', '[]'::jsonb) as descr,
      coalesce(x->'platforms', '{}'::jsonb) as plat,
      (select l from jsonb_array_elements(coalesce(x->'supported_languages', '[]'::jsonb)) l where (l->>'elanguage')::int = 6 limit 1) as sc,
      coalesce(x->'categories'->'controller_categoryids', '[]'::jsonb) as ctrl,
      coalesce(nullif(x->'assets'->>'header', 'header.jpg'), '') as header,
      coalesce(x->'assets'->>'community_icon', '') as icon
    from jsonb_array_elements(coalesce(items, '[]'::jsonb)) x
    where x->>'appid' is not null and coalesce(x->>'name', '') <> ''
  ), item as (
    select appid, name, release_ts, soon, pct, total, cn_pct, cn_total,
      case when free then 0 when p_restricted then -1 else coalesce((po->>'final_price_in_cents')::int, -1) end as price,
      case when not p_restricted and coalesce((po->>'discount_pct')::int, 0) > 0 then coalesce((po->>'original_price_in_cents')::int, 0) else 0 end as original,
      case when p_restricted then 0 else coalesce((po->>'discount_pct')::int, 0) end as discount,
      case when p_restricted then 0 else coalesce((po->'active_discounts'->0->>'discount_end_date')::bigint, 0) end as discount_end,
      tags,
      (case when (plat->>'windows')::boolean then 1 else 0 end)
      | (case when (plat->>'mac')::boolean then 2 else 0 end)
      | (case when (plat->>'steamos_linux')::boolean then 4 else 0 end)
      | (case when (sc->>'supported')::boolean or (sc->>'subtitles')::boolean then 8 else 0 end)
      | (case when (sc->>'full_audio')::boolean then 16 else 0 end)
      | (case when free then 32 else 0 end)
      | (case when soon then 64 else 0 end)
      | (coalesce((plat->>'steam_deck_compat_category')::int, 0) << 7)
      | (case when (plat->'vr_support'->>'vrhmd')::boolean then 512 else 0 end)
      | (case when ctrl @> '28'::jsonb then 1024 else 0 end)
      | (case when descr @> '3'::jsonb or descr @> '4'::jsonb then 2048 else 0 end) as flags,
      header, icon,
      (descr @> '3'::jsonb or descr @> '4'::jsonb) as adult
    from src
  ), old as (
    select c.appid, c.price, c.soon from public.pp_catalog c join item r on r.appid = c.appid
  ), ev as (
    insert into public.pp_events (kind, appid, name, header, old_value, new_value)
    select 'new', r.appid, r.name, r.header, null, r.price from item r
      where p_log and not exists (select 1 from old o where o.appid = r.appid)
    union all
    select 'drop', r.appid, r.name, r.header, o.price, r.price from item r join old o on o.appid = r.appid
      where not p_restricted and o.price > 0 and r.price >= 0 and r.price < o.price
    union all
    select 'released', r.appid, r.name, r.header, null, r.price from item r join old o on o.appid = r.appid
      where o.soon and not r.soon
  )
  insert into public.pp_catalog as c (appid, name, release_ts, soon, pct, total, cn_pct, cn_total, price, original, discount, discount_end, tags, flags, header, icon, adult, first_seen)
  select appid, name, release_ts, soon, pct, total, cn_pct, cn_total, price, original, discount, discount_end, tags, flags, header, icon, adult,
         case when p_log then now() end
  from item
  on conflict (appid) do update set
    name = excluded.name, release_ts = excluded.release_ts, soon = excluded.soon, pct = excluded.pct, total = excluded.total,
    cn_pct = excluded.cn_pct, cn_total = excluded.cn_total, price = excluded.price, original = excluded.original,
    discount = excluded.discount, discount_end = excluded.discount_end, tags = excluded.tags, flags = excluded.flags,
    header = excluded.header, icon = excluded.icon, adult = excluded.adult, updated_at = now(),
    price_changed_at = case when c.price is distinct from excluded.price then now() else c.price_changed_at end
  where not p_restricted and
    (c.name, c.pct, c.total, c.price, c.discount, c.flags, c.header, c.release_ts)
    is distinct from
    (excluded.name, excluded.pct, excluded.total, excluded.price, excluded.discount, excluded.flags, excluded.header, excluded.release_ts);
  get diagnostics n = row_count;
  return n;
end $$;

-- 3) 商店接口地址 ----------------------------------------------------------
create or replace function public.pp_full_request()
returns json language sql immutable as $$
  select json_build_object('include_reviews', true, 'include_release', true, 'include_platforms', true,
    'include_tag_count', 8, 'include_assets', true, 'include_supported_languages', true)
$$;

create or replace function public.pp_query_url(p_start int, p_count int, p_cc text)
returns text language sql set search_path = public, extensions as $$
  select 'https://api.steampowered.com/IStoreQueryService/Query/v1/?input_json=' || extensions.urlencode(
    json_build_object(
      'query', json_build_object('start', p_start, 'count', p_count, 'sort', 2,   -- 按 AppID 升序：最新的游戏在末尾
        'filters', json_build_object('type_filters', json_build_object('include_games', true))),
      'context', json_build_object('language', 'schinese', 'country_code', p_cc),
      'data_request', public.pp_full_request())::text)
$$;

-- 4) 全库轮询爬取（每分钟几页，约 1~2 小时扫完一轮，之后循环） ----------------
create or replace function public.pp_crawl_catalog(p_pages int default 3)
returns void language plpgsql security definer set search_path = public as $$
declare s public.pp_crawl_state; j jsonb; cc text; i int; n int := 0; tot int;
begin
  if not pg_try_advisory_xact_lock(hashtext('pp_crawl')) then return; end if;
  select * into s from pp_crawl_state where id = 1;
  -- 国区为主；美区、日区轮流补齐国区没上架的游戏
  cc := case s.sweeps % 4 when 1 then 'US' when 3 then 'JP' else 'CN' end;
  for i in 1 .. greatest(1, least(p_pages, 10)) loop
    j := pp_get(pp_query_url(s.cursor, 1000, cc), 25);
    if j->'response'->'store_items' is null then
      insert into pp_runs(job, ok, error) values ('crawl', false, cc || ' 起点 ' || s.cursor || ' 请求失败');
      exit;
    end if;
    n := n + pp_upsert_items(j->'response'->'store_items', cc <> 'CN', s.sweeps >= 4);
    tot := (j->'response'->'metadata'->>'total_matching_records')::int;
    s.total := coalesce(tot, s.total);
    s.cursor := s.cursor + 1000;
    if s.cursor >= s.total then s.cursor := 0; s.sweeps := s.sweeps + 1; exit; end if;
  end loop;
  update pp_crawl_state set cursor = s.cursor, total = s.total, sweeps = s.sweeps, last_run = now() where id = 1;
  insert into pp_runs(job, ok, rows) values ('crawl', true, n);
end $$;

-- 5) 新游发现（每 3 分钟）：目录末尾 + 商店“最新发售” --------------------------
create or replace function public.pp_discover()
returns void language plpgsql security definer set search_path = public, extensions as $$
declare j jsonb; tot int; ids int[]; batch int[]; i int; n int := 0; before bigint; added int;
begin
  if not pg_try_advisory_xact_lock(hashtext('pp_discover')) then return; end if;
  select coalesce(max(id), 0) into before from pp_events;

  select total into tot from pp_crawl_state where id = 1;
  if coalesce(tot, 0) = 0 then
    j := pp_get(pp_query_url(0, 1, 'CN'), 15);
    tot := (j->'response'->'metadata'->>'total_matching_records')::int;
  end if;
  if tot is not null then
    j := pp_get(pp_query_url(greatest(tot - 300, 0), 500, 'CN'), 25);
    if j->'response'->'store_items' is not null then
      n := n + pp_upsert_items(j->'response'->'store_items', false, true);
      update pp_crawl_state set total = coalesce((j->'response'->'metadata'->>'total_matching_records')::int, total) where id = 1;
    end if;
  end if;

  j := pp_get('https://store.steampowered.com/search/results/?sort_by=Released_DESC&category1=998&json=1&count=100', 15);
  select array_agg(distinct m[1]::int) into ids
    from jsonb_array_elements(coalesce(j->'items', '[]'::jsonb)) x,
         lateral regexp_match(x->>'logo', '/apps/([0-9]+)/') m
   where m is not null and not exists (select 1 from pp_catalog c where c.appid = m[1]::int);
  if ids is not null then
    for i in 0 .. (array_length(ids, 1) - 1) / 40 loop
      batch := ids[i * 40 + 1 : i * 40 + 40];
      j := pp_get('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' || extensions.urlencode(
        json_build_object('ids', (select json_agg(json_build_object('appid', a)) from unnest(batch) a),
          'context', json_build_object('language', 'schinese', 'country_code', 'CN'),
          'data_request', pp_full_request())::text), 20);
      if j->'response'->'store_items' is not null then
        n := n + pp_upsert_items(j->'response'->'store_items', false, true);
      end if;
    end loop;
  end if;

  -- 新发现的游戏立刻纳入在线追踪
  insert into pp_tracked(appid, priority)
    select distinct appid, 30 from pp_events where id > before and kind in ('new', 'released')
  on conflict (appid) do nothing;
  get diagnostics added = row_count;
  delete from pp_events where ts < now() - interval '30 days';
  update pp_crawl_state set last_discover = now() where id = 1;
  insert into pp_runs(job, ok, rows) values ('discover', tot is not null, added);
end $$;

-- 6) 长尾在线人数：全库轮转采样，发现突然变热的游戏自动升级为重点追踪 --------------
create or replace function public.pp_collect_wide(p_n int default 300)
returns void language plpgsql security definer set search_path = public as $$
declare a record; j jsonb; n int := 0; v int;
begin
  if not pg_try_advisory_xact_lock(hashtext('pp_wide')) then return; end if;
  for a in
    select appid from pp_catalog
     where not soon
     order by players_at asc nulls first, total desc
     limit least(p_n, 600)
  loop
    j := pp_get('https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=' || a.appid, 4);
    v := case when j->'response'->>'result' = '1' then (j->'response'->>'player_count')::int end;
    update pp_catalog set players = v, players_at = now() where appid = a.appid;
    if v >= 300 then
      insert into pp_tracked(appid, priority) values (a.appid, 40) on conflict (appid) do nothing;
    end if;
    n := n + 1;
  end loop;
  insert into pp_runs(job, ok, rows) values ('wide', true, n);
end $$;

-- 7) 前端读取接口 -----------------------------------------------------------
-- 返回与静态 core.json 相同的行格式，前端直接合并：新游 + 价格变化
create or replace function public.pp_delta(p_since bigint, p_limit int default 3000)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(appid, name, release_ts / 86400, pct, total, price, original, discount,
      discount_end, to_jsonb(tags[1:5]), flags, header, cn_pct, cn_total, coalesce(players, -1), icon)), '[]'::jsonb)
  from (
    select * from pp_catalog
     where first_seen > to_timestamp(p_since) or price_changed_at > to_timestamp(p_since)
     order by greatest(coalesce(first_seen, 'epoch'), coalesce(price_changed_at, 'epoch')) desc
     limit least(greatest(p_limit, 1), 8000)
  ) q
$$;

create or replace function public.pp_crawl_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'count', (select count(*) from pp_catalog),
    'adult', (select count(*) from pp_catalog where adult),
    'new24h', (select count(*) from pp_events where kind = 'new' and ts > now() - interval '24 hours'),
    'sampled', (select count(*) from pp_catalog where players_at > now() - interval '48 hours'),
    'cursor', s.cursor, 'total', s.total, 'sweeps', s.sweeps,
    'last_run', s.last_run, 'last_discover', s.last_discover)
  from pp_crawl_state s where id = 1
$$;

-- 8) 权限：公开只读；内部任务函数不对外开放 ----------------------------------
do $$
declare t text;
begin
  foreach t in array array['pp_catalog', 'pp_events', 'pp_crawl_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('drop policy if exists "public read" on public.%I', t);
    execute format('create policy "public read" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

revoke execute on function public.pp_upsert_items(jsonb, boolean, boolean), public.pp_query_url(int, int, text),
  public.pp_full_request(), public.pp_crawl_catalog(int), public.pp_discover(), public.pp_collect_wide(int)
  from public, anon, authenticated;
grant execute on function public.pp_delta(bigint, int), public.pp_crawl_status() to anon, authenticated;

do $$ begin
  alter publication supabase_realtime add table public.pp_events;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- 9) 定时任务 --------------------------------------------------------------
select cron.schedule('pp-crawl', '* * * * *', $c$set statement_timeout = '150s'; select public.pp_crawl_catalog(3)$c$);
select cron.schedule('pp-discover', '*/3 * * * *', $c$set statement_timeout = '170s'; select public.pp_discover()$c$);
select cron.schedule('pp-wide', '1-59/3 * * * *', $c$set statement_timeout = '170s'; select public.pp_collect_wide(300)$c$);

select '06 完成：全库爬取已启动，约 1~2 小时扫完首轮' as result, public.pp_crawl_status() as status;
