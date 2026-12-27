-- PlayPulse 05：扩大采集 + 新游雷达 + 榜单聚合接口
-- 前提：01、02 已执行过（你的项目已经执行）。在 Supabase 控制台 → SQL Editor 整段粘贴 → Run。
-- 可重复执行。只新增对象 / 覆盖 pp_ 开头的函数和定时任务；
-- 唯一会删数据的地方：在线人数“原始采样”保留期从 30 天改为 10 天（更早的已按天汇总进 pp_player_daily）。

alter table public.pp_tracked add column if not exists last_players int;
alter table public.pp_tracked add column if not exists players_at timestamptz;

create table if not exists public.pp_new_games (
  appid int primary key,
  name text not null,
  release bigint not null default 0,       -- 发售时间（秒）
  soon boolean not null default false,
  price int not null default -1,           -- 分；-1 国区无售
  original int not null default 0,
  discount int not null default 0,
  header text not null default '',
  pct int not null default -1,
  total int not null default 0,
  tags int[] not null default '{}',
  flags int not null default 0,
  first_seen timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pp_new_games_release on public.pp_new_games (release desc);
alter table public.pp_new_games enable row level security;
revoke all on public.pp_new_games from anon, authenticated;
grant select on public.pp_new_games to anon, authenticated;
drop policy if exists "public read" on public.pp_new_games;
create policy "public read" on public.pp_new_games for select to anon, authenticated using (true);

-- 1) 修复追踪名单：原函数读 store_items，但不带 data_request 时接口只返回 ids，导致只追踪到约 130 款
create or replace function public.pp_seed_tracked()
returns void language plpgsql security definer set search_path = public, extensions as $$
declare j jsonb; s int; n int := 0; c int;
begin
  j := pp_get('https://api.steampowered.com/ISteamChartsService/GetGamesByConcurrentPlayers/v1/');
  if j is not null then
    insert into pp_tracked(appid, priority)
    select (x->>'appid')::int, 100 from jsonb_array_elements(j->'response'->'ranks') x
    on conflict (appid) do update set priority = greatest(pp_tracked.priority, 100);
  end if;
  foreach s in array array[0, 1000, 2000, 3000] loop
    exit when (select count(*) from pp_tracked) >= 4500;
    j := pp_get('https://api.steampowered.com/IStoreQueryService/Query/v1/?input_json=' || extensions.urlencode(
      json_build_object('query', json_build_object('start', s, 'count', 1000, 'sort', 12,
        'filters', json_build_object('type_filters', json_build_object('include_games', true))),
        'context', json_build_object('language','schinese','country_code','CN'))::text), 25);
    if j is not null then
      insert into pp_tracked(appid, priority)
      select (x->>'appid')::int, 10 from jsonb_array_elements(coalesce(j->'response'->'ids', '[]'::jsonb)) x
      where x->>'appid' is not null
      on conflict do nothing;
      get diagnostics c = row_count; n := n + c;
    end if;
  end loop;
  insert into pp_tracked(appid, priority) select distinct appid, 90 from pp_watchlist
  on conflict (appid) do update set priority = greatest(pp_tracked.priority, 90);
  insert into pp_runs(job, ok, rows) values ('seed', true, n);
end $$;

-- 2) 分层采集在线人数：hot = 人数最高的一批（每 10 分钟），warm = 最久没采的一批（每 10 分钟轮换）
create or replace function public.pp_collect_batch(p_mode text, p_n int)
returns void language plpgsql security definer set search_path = public as $$
declare a record; j jsonb; n int := 0; v int; t timestamptz := date_bin('10 minutes', now(), timestamptz '2020-01-01');
  started timestamptz := clock_timestamp();
begin
  if not pg_try_advisory_xact_lock(hashtext('pp_players_' || p_mode)) then return; end if;
  for a in
    select appid from pp_tracked
    order by case when p_mode = 'hot' then coalesce(last_players, priority * 100) end desc nulls last,
             case when p_mode = 'warm' then players_at end asc nulls first,
             priority desc
    limit p_n
  loop
    exit when clock_timestamp() - started > interval '7 minutes';
    j := pp_get('https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=' || a.appid, 4);
    v := case when (j->'response'->>'result') = '1' then (j->'response'->>'player_count')::int end;
    update pp_tracked set players_at = now(), last_players = coalesce(v, last_players, 0) where appid = a.appid;
    if v is not null then
      insert into pp_player_counts values (a.appid, t, v) on conflict do nothing;
      n := n + 1;
    end if;
  end loop;
  insert into pp_runs(job, ok, rows) values (case when p_mode = 'hot' then 'players' else 'players-warm' end, n > 0, n);
end $$;

-- 3) 价格与评价：每次处理最久未检查的 p_n 款
create or replace function public.pp_collect_prices_n(p_n int)
returns void language plpgsql security definer set search_path = public as $$
declare ids int[]; batch int[]; j jsonb; i int; n int := 0;
begin
  select array_agg(appid) into ids from (
    select appid from pp_tracked order by checked_at asc nulls first, priority desc limit p_n) q;
  if ids is null then return; end if;
  for i in 0 .. (array_length(ids, 1) - 1) / 50 loop
    batch := ids[i * 50 + 1 : i * 50 + 50];
    j := pp_get(pp_items_url(batch), 10);
    if j is not null then
      n := n + pp_store_items(j);
      update pp_tracked set checked_at = now() where appid = any(batch);
    end if;
  end loop;
  insert into pp_runs(job, ok, rows) values ('prices', n > 0, n);
end $$;

-- 4) 新游雷达：抓商店“最新发售 / 热门新品 / 即将推出”，再批量取详情
create or replace function public.pp_collect_new()
returns void language plpgsql security definer set search_path = public, extensions as $$
declare j jsonb; q text; ids int[] := '{}'; batch int[]; i int; n int := 0; x jsonb; po jsonb; rv jsonb; f int; d int;
begin
  foreach q in array array['sort_by=Released_DESC', 'sort_by=Released_DESC&start=100', 'filter=popularnew', 'filter=popularcomingsoon', 'filter=topsellers'] loop
    j := pp_get('https://store.steampowered.com/search/results/?query&count=100&category1=998&infinite=1&json=1&cc=cn&l=schinese&' || q, 15);
    if j is not null then
      ids := ids || array(select distinct (m)[1]::int from regexp_matches(coalesce(j->>'results_html', ''), 'data-ds-appid="([0-9]+)"', 'g') m);
    end if;
  end loop;
  -- 顺带刷新近 30 天新品里最久没更新的一批
  ids := ids || array(select appid from pp_new_games where first_seen > now() - interval '30 days' order by updated_at limit 100);
  ids := array(select distinct u from unnest(ids) u);
  if coalesce(array_length(ids, 1), 0) = 0 then
    insert into pp_runs(job, ok, error) values ('new', false, '搜索页无结果'); return;
  end if;
  for i in 0 .. (array_length(ids, 1) - 1) / 50 loop
    batch := ids[i * 50 + 1 : i * 50 + 50];
    j := pp_get('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' || extensions.urlencode(
      json_build_object('ids', (select json_agg(json_build_object('appid', a)) from unnest(batch) a),
        'context', json_build_object('language','schinese','country_code','CN'),
        'data_request', json_build_object('include_reviews', true, 'include_release', true, 'include_assets', true,
          'include_platforms', true, 'include_tag_count', 5, 'include_supported_languages', true))::text), 15);
    continue when j is null;
    for x in select * from jsonb_array_elements(coalesce(j->'response'->'store_items', '[]'::jsonb)) loop
      continue when x->>'appid' is null or coalesce(x->>'name', '') = '' or coalesce(x->>'type', '0') <> '0';
      -- 不再跳过成人内容：只在 flags 里打 2048 标记（前端显示 18+ 并可一键隐藏）
      po := x->'best_purchase_option';
      rv := x->'reviews'->'summary_filtered';
      d := coalesce((po->>'discount_pct')::int, 0);
      f := (case when (x->'platforms'->>'windows')::boolean then 1 else 0 end)
         + (case when (x->'platforms'->>'mac')::boolean then 2 else 0 end)
         + (case when (x->'platforms'->>'steamos_linux')::boolean then 4 else 0 end)
         + (case when exists (select 1 from jsonb_array_elements(coalesce(x->'supported_languages', '[]'::jsonb)) l
                  where l->>'elanguage' = '6' and (coalesce((l->>'supported')::boolean, false) or coalesce((l->>'subtitles')::boolean, false))) then 8 else 0 end)
         + (case when (x->>'is_free')::boolean then 32 else 0 end)
         + (case when (x->'release'->>'is_coming_soon')::boolean then 64 else 0 end)
         + (case when coalesce(x->'content_descriptorids', '[]'::jsonb) @> '[3]' or coalesce(x->'content_descriptorids', '[]'::jsonb) @> '[4]' then 2048 else 0 end);
      insert into pp_new_games as g (appid, name, release, soon, price, original, discount, header, pct, total, tags, flags, updated_at)
      values (
        (x->>'appid')::int, x->>'name',
        coalesce((x->'release'->>'original_release_date')::bigint, (x->'release'->>'steam_release_date')::bigint, 0),
        coalesce((x->'release'->>'is_coming_soon')::boolean, false),
        case when coalesce((x->>'is_free')::boolean, false) then 0 else coalesce((po->>'final_price_in_cents')::int, -1) end,
        case when d > 0 then coalesce((po->>'original_price_in_cents')::int, 0) else 0 end, d,
        coalesce(nullif(x->'assets'->>'header', 'header.jpg'), ''),
        case when coalesce((rv->>'review_count')::int, 0) > 0 then (rv->>'percent_positive')::int else -1 end,
        coalesce((rv->>'review_count')::int, 0),
        array(select (t)::int from jsonb_array_elements_text(coalesce(x->'tagids', '[]'::jsonb)) t limit 5),
        f, now())
      on conflict (appid) do update set name = excluded.name, release = excluded.release, soon = excluded.soon,
        price = excluded.price, original = excluded.original, discount = excluded.discount, header = excluded.header,
        pct = excluded.pct, total = excluded.total, tags = excluded.tags, flags = excluded.flags, updated_at = now();
      n := n + 1;
      -- 有热度的新品纳入在线人数与价格追踪
      if coalesce((rv->>'review_count')::int, 0) >= 10 and (select count(*) from pp_tracked) < 5000 then
        insert into pp_tracked(appid, priority) values ((x->>'appid')::int, 30) on conflict do nothing;
      end if;
    end loop;
  end loop;
  delete from pp_new_games where first_seen < now() - interval '150 days';
  insert into pp_runs(job, ok, rows) values ('new', n > 0, n);
end $$;

-- 5) 榜单聚合：一次返回前 N 名及降采样曲线，避免网页下载几万行原始数据
create or replace function public.pp_board(p_hours int default 24, p_limit int default 100)
returns jsonb language sql stable security definer set search_path = public as $$
  with cfg as (
    select least(greatest(p_hours, 1), 2160) as h, greatest(600, least(greatest(p_hours, 1), 240) * 3600 / 96) as w
  ), latest as (
    select distinct on (appid) appid, players, ts from pp_player_counts
    where ts > now() - interval '4 hours' order by appid, ts desc
  ), top as (
    select appid, players, ts from latest order by players desc limit least(greatest(p_limit, 1), 200)
  ), pts as (
    select c.appid, extract(epoch from date_bin(make_interval(secs => (select w from cfg)), c.ts, timestamptz '2020-01-01'))::bigint as t,
           round(avg(c.players))::int as v, max(c.players) as pk
    from pp_player_counts c join top using (appid)
    where (select h from cfg) <= 240 and c.ts > now() - make_interval(hours => (select h from cfg))
    group by 1, 2
    union all
    select d.appid, extract(epoch from d.day::timestamp)::bigint, d.avg_players, d.peak
    from pp_player_daily d join top using (appid)
    where (select h from cfg) > 240 and d.day > current_date - ((select h from cfg) / 24)
  ), agg as (
    select appid, jsonb_agg(jsonb_build_array(t, v) order by t) as s, max(pk) as peak from pts group by appid
  )
  select jsonb_build_object(
    'at', coalesce((select extract(epoch from max(ts))::bigint from top), 0),
    'rows', coalesce((select jsonb_agg(jsonb_build_array(top.appid, top.players, greatest(coalesce(agg.peak, 0), top.players), coalesce(agg.s, '[]'::jsonb)) order by top.players desc)
                      from top left join agg using (appid)), '[]'::jsonb))
$$;

-- 6) 原始采样保留 10 天，超出部分看日汇总
create or replace function public.pp_rollup()
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into pp_player_daily
  select appid, ts::date, round(avg(players))::int, max(players), min(players)
  from pp_player_counts where ts >= current_date - 3 and ts < current_date group by appid, ts::date
  on conflict (appid, day) do update set avg_players = excluded.avg_players, peak = excluded.peak, low = excluded.low;
  delete from pp_player_counts where ts < now() - interval '10 days';
  delete from pp_player_daily where day < current_date - 400;
  delete from pp_review_daily where day < current_date - 400;
  delete from pp_site_stats where ts < now() - interval '60 days';
  delete from pp_cache where fetched_at < now() - interval '3 days';
  delete from pp_runs where ran_at < now() - interval '14 days';
  insert into pp_runs(job, ok) values ('rollup', true);
end $$;

revoke execute on function public.pp_seed_tracked(), public.pp_collect_batch(text, int), public.pp_collect_prices_n(int),
  public.pp_collect_new(), public.pp_rollup() from public, anon, authenticated;
grant execute on function public.pp_board(int, int) to anon, authenticated;

-- 7) 定时任务（同名覆盖）。statement_timeout 放宽到 8 分钟，避免长任务被中断
select cron.schedule('pp-players', '*/10 * * * *', $c$set statement_timeout = '8min'; select public.pp_collect_batch('hot', 150)$c$);
select cron.schedule('pp-players-warm', '5-59/10 * * * *', $c$set statement_timeout = '8min'; select public.pp_collect_batch('warm', 350)$c$);
select cron.schedule('pp-prices', '17,47 * * * *', $c$set statement_timeout = '8min'; select public.pp_collect_prices_n(500)$c$);
select cron.schedule('pp-new', '7,37 * * * *', $c$set statement_timeout = '8min'; select public.pp_collect_new()$c$);
select cron.schedule('pp-seed', '40 3 * * *', $c$set statement_timeout = '8min'; select public.pp_seed_tracked()$c$);

-- 立即初始化一次（约 1 分钟）
set statement_timeout = '5min';
select public.pp_seed_tracked();
select public.pp_collect_new();

select '05 完成' as result,
  (select count(*) from public.pp_tracked) as 追踪游戏数,
  (select count(*) from public.pp_new_games) as 新游数;
