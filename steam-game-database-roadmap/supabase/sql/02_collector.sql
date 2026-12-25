-- PlayPulse 02：数据库内自动采集（http + pg_cron，不需要任何密钥）
-- 先执行 01_schema.sql。本文件可重复执行。
create extension if not exists http with schema extensions;
create extension if not exists pg_cron;

-- 内部工具：请求 Steam 并解析 JSON（不对外开放）
create or replace function public.pp_get(url text, timeout_s int default 8)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r extensions.http_response;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', timeout_s::text);
  r := extensions.http_get(url);
  if r.status <> 200 then return null; end if;
  return r.content::jsonb;
exception when others then return null;
end $$;

create or replace function public.pp_items_url(ids int[])
returns text language sql set search_path = public, extensions as $$
  select 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' || extensions.urlencode(
    json_build_object(
      'ids', (select json_agg(json_build_object('appid', i)) from unnest(ids) i),
      'context', json_build_object('language','schinese','country_code','CN'),
      'data_request', json_build_object('include_reviews',true))::text)
$$;

-- 全站在线（每 10 分钟）
create or replace function public.pp_collect_site()
returns void language plpgsql security definer set search_path = public as $$
declare j jsonb;
begin
  j := pp_get('https://www.valvesoftware.com/en/about/stats');
  if j->>'users_online' is null or j->>'users_ingame' is null then insert into pp_runs(job, ok, error) values ('site', false, '请求失败'); return; end if;
  insert into pp_site_stats values (date_trunc('minute', now()),
    replace(j->>'users_online', ',', '')::int, replace(j->>'users_ingame', ',', '')::int)
  on conflict do nothing;
  insert into pp_runs(job, ok, rows) values ('site', true, 1);
end $$;

-- 追踪名单：热门榜 + 商店热度前 2000（每天）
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
  foreach s in array array[0, 1000] loop
    j := pp_get('https://api.steampowered.com/IStoreQueryService/Query/v1/?input_json=' || extensions.urlencode(
      json_build_object('query', json_build_object('start', s, 'count', 1000, 'sort', 12,
        'filters', json_build_object('type_filters', json_build_object('include_games', true))),
        'context', json_build_object('language','schinese','country_code','CN'))::text), 20);
    if j is not null then
      insert into pp_tracked(appid, priority)
      select (x->>'appid')::int, 10 from jsonb_array_elements(j->'response'->'store_items') x
      where x->>'appid' is not null
      on conflict do nothing;
      get diagnostics c = row_count; n := n + c;
    end if;
  end loop;
  -- 用户关注的游戏优先
  insert into pp_tracked(appid, priority) select distinct appid, 90 from pp_watchlist
  on conflict (appid) do update set priority = greatest(pp_tracked.priority, 90);
  insert into pp_runs(job, ok, rows) values ('seed', true, n);
end $$;

-- 在线人数（每 30 分钟，优先级最高的 150 款）
create or replace function public.pp_collect_players()
returns void language plpgsql security definer set search_path = public as $$
declare a record; j jsonb; n int := 0; t timestamptz := date_bin('30 minutes', now(), timestamptz '2020-01-01');
begin
  for a in select appid from pp_tracked order by priority desc, added_at limit 150 loop
    j := pp_get('https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=' || a.appid, 4);
    if (j->'response'->>'result') = '1' then
      insert into pp_player_counts values (a.appid, t, (j->'response'->>'player_count')::int) on conflict do nothing;
      n := n + 1;
    end if;
  end loop;
  insert into pp_runs(job, ok, rows) values ('players', n > 0, n);
end $$;

-- 写入一批价格与评价（价格仅变化时记录）
create or replace function public.pp_store_items(j jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare x jsonb; po jsonb; rv jsonb; cn jsonb; id int; p int; o int; d int; n int := 0; last record;
begin
  for x in select * from jsonb_array_elements(coalesce(j->'response'->'store_items', '[]'::jsonb)) loop
    id := (x->>'appid')::int;
    if id is null then continue; end if;
    po := x->'best_purchase_option';
    if po is not null and po->>'final_price_in_cents' is not null then
      p := (po->>'final_price_in_cents')::int;
      d := coalesce((po->>'discount_pct')::int, 0);
      o := coalesce((po->>'original_price_in_cents')::int, p);
      select price, discount into last from pp_price_history where appid = id order by ts desc limit 1;
      if not found or last.price <> p or last.discount <> d then
        insert into pp_price_history(appid, price, original, discount) values (id, p, o, d) on conflict do nothing;
      end if;
    end if;
    rv := x->'reviews'->'summary_filtered';
    cn := x->'reviews'->'summary_language_specific';
    if coalesce((rv->>'review_count')::int, 0) > 0 then
      insert into pp_review_daily values (id, current_date, (rv->>'review_count')::int, (rv->>'percent_positive')::int,
        coalesce((cn->>'review_count')::int, 0), coalesce((cn->>'percent_positive')::int, 0))
      on conflict (appid, day) do update set total = excluded.total, pct = excluded.pct, cn_total = excluded.cn_total, cn_pct = excluded.cn_pct;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- 价格与评价（每小时处理最久未检查的 400 款）
create or replace function public.pp_collect_prices()
returns void language plpgsql security definer set search_path = public as $$
declare ids int[]; batch int[]; j jsonb; i int; n int := 0;
begin
  select array_agg(appid) into ids from (
    select appid from pp_tracked order by checked_at asc nulls first, priority desc limit 400) q;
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

-- 每日汇总与清理（控制免费版 500MB 容量）
create or replace function public.pp_rollup()
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into pp_player_daily
  select appid, ts::date, round(avg(players))::int, max(players), min(players)
  from pp_player_counts where ts >= current_date - 2 and ts < current_date group by appid, ts::date
  on conflict (appid, day) do update set avg_players = excluded.avg_players, peak = excluded.peak, low = excluded.low;
  delete from pp_player_counts where ts < now() - interval '30 days';
  delete from pp_review_daily where day < current_date - 400;
  delete from pp_site_stats where ts < now() - interval '60 days';
  delete from pp_cache where fetched_at < now() - interval '3 days';
  delete from pp_runs where ran_at < now() - interval '14 days';
  insert into pp_runs(job, ok) values ('rollup', true);
end $$;

-- 网页按需实时查询（带缓存与全局限流，任何游戏都能查）
create or replace function public.pp_live(p_appid int, p_kind text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text; ttl interval; url text; cached record; j jsonb; out jsonb;
begin
  if p_appid <= 0 or p_appid > 100000000 then return null; end if;
  k := p_kind || ':' || p_appid;
  ttl := case p_kind when 'players' then interval '5 minutes' when 'histogram' then interval '1 day'
    when 'news' then interval '6 hours' when 'achievements' then interval '2 days' when 'item' then interval '3 days' else null end;
  if p_kind ~ '^price_(cn|us|jp|kr|hk|ru|in|br|gb|de)$' then ttl := interval '12 hours'; end if;
  if ttl is null then return null; end if;
  select data, fetched_at into cached from pp_cache where key = k;
  if found and cached.fetched_at > now() - ttl then return cached.data; end if;
  -- 全局限流：每分钟最多 90 次外部请求
  if (select count(*) from pp_cache where fetched_at > now() - interval '1 minute') >= 90 then
    return cached.data;
  end if;
  url := case
    when p_kind = 'item' or p_kind like 'price\_%' then 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' || extensions.urlencode(
      json_build_object('ids', json_build_array(json_build_object('appid', p_appid)),
        'context', json_build_object('language', 'schinese', 'country_code', case when p_kind = 'item' then 'CN' else upper(right(p_kind, 2)) end),
        'data_request', json_build_object('include_basic_info', true, 'include_screenshots', true, 'include_supported_languages', true, 'include_assets', true))::text)
    else case p_kind
    when 'players' then 'https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=' || p_appid
    when 'histogram' then 'https://store.steampowered.com/appreviewhistogram/' || p_appid || '?l=schinese'
    when 'news' then 'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?count=12&maxlength=180&feeds=steam_community_announcements&appid=' || p_appid
    else 'https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=' || p_appid end end;
  j := pp_get(url, 2);
  if j is null then return cached.data; end if;
  if p_kind = 'item' then
    select jsonb_build_object(
      'desc', coalesce(x->'basic_info'->>'short_description', ''),
      'dev', coalesce((select jsonb_agg(d->'name') from jsonb_array_elements(x->'basic_info'->'developers') d), '[]'::jsonb),
      'pub', coalesce((select jsonb_agg(d->'name') from jsonb_array_elements(x->'basic_info'->'publishers') d), '[]'::jsonb),
      'shots', coalesce((select jsonb_agg(d->'filename') from jsonb_array_elements(x->'screenshots'->'all_ages_screenshots') d), '[]'::jsonb),
      'langs', coalesce((select jsonb_agg(jsonb_build_array((d->>'elanguage')::int, coalesce((d->>'supported')::boolean, false)::int,
                 coalesce((d->>'full_audio')::boolean, false)::int, coalesce((d->>'subtitles')::boolean, false)::int))
               from jsonb_array_elements(x->'supported_languages') d), '[]'::jsonb),
      'hero', coalesce(x->'assets'->>'library_hero', ''))
    into out from (select j->'response'->'store_items'->0 as x) q;
  elsif p_kind like 'price\_%' then
    select jsonb_build_object('cents', (po->>'final_price_in_cents')::bigint, 'text', po->>'formatted_final_price',
      'discount', coalesce((po->>'discount_pct')::int, 0)) into out
    from (select j->'response'->'store_items'->0->'best_purchase_option' as po) q where po is not null;
  else
  out := case p_kind
    when 'players' then case when j->'response'->>'result' = '1' then jsonb_build_object('players', (j->'response'->>'player_count')::int, 'ts', extract(epoch from now())::bigint) end
    when 'histogram' then (select jsonb_build_object('hist', coalesce(jsonb_agg(jsonb_build_array(x->'date', x->'recommendations_up', x->'recommendations_down')), '[]'::jsonb))
      from jsonb_array_elements(coalesce(j->'results'->'rollups', '[]'::jsonb)) x)
    when 'news' then (select jsonb_build_object('news', coalesce(jsonb_agg(jsonb_build_array(x->'date', x->'title', x->'url')), '[]'::jsonb))
      from jsonb_array_elements(coalesce(j->'appnews'->'newsitems', '[]'::jsonb)) x)
    else (select jsonb_build_object('ach', coalesce(jsonb_agg(round((x->>'percent')::numeric, 1)), '[]'::jsonb))
      from jsonb_array_elements(coalesce(j->'achievementpercentages'->'achievements', '[]'::jsonb)) x) end;
  end if;
  if out is null then return cached.data; end if;
  insert into pp_cache values (k, out, now()) on conflict (key) do update set data = excluded.data, fetched_at = now();
  -- 被访问的游戏纳入追踪（总量上限 5000）
  if p_kind = 'players' and (select count(*) from pp_tracked) < 5000 then
    insert into pp_tracked(appid, priority) values (p_appid, 20) on conflict do nothing;
    if (out->>'players') is not null then
      insert into pp_player_counts values (p_appid, date_bin('30 minutes', now(), timestamptz '2020-01-01'), (out->>'players')::int) on conflict do nothing;
    end if;
  end if;
  return out;
end $$;

-- 周 × 小时活跃热力图（北京时间）
create or replace function public.pp_weekhour(p_appid int)
returns table(dow int, hour int, players int) language sql stable security invoker set search_path = public as $$
  select extract(isodow from ts at time zone 'Asia/Shanghai')::int, extract(hour from ts at time zone 'Asia/Shanghai')::int, round(avg(players))::int
  from pp_player_counts where appid = p_appid group by 1, 2
$$;

create or replace function public.pp_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'db_mb', round(pg_database_size(current_database()) / 1048576.0, 1),
    'tracked', (select count(*) from pp_tracked),
    'first_sample', (select min(ts) from pp_site_stats),
    'jobs', (select coalesce(jsonb_agg(q), '[]'::jsonb) from (select distinct on (job) job, ran_at, ok, rows from pp_runs order by job, ran_at desc) q))
$$;

-- 权限：内部函数不对外开放
revoke execute on function public.pp_get(text, int), public.pp_items_url(int[]), public.pp_collect_site(), public.pp_seed_tracked(),
  public.pp_collect_players(), public.pp_store_items(jsonb), public.pp_collect_prices(), public.pp_rollup() from public, anon, authenticated;
grant execute on function public.pp_live(int, text), public.pp_weekhour(int), public.pp_status() to anon, authenticated;

-- 定时任务（同名任务会被覆盖，不会重复）
select cron.schedule('pp-site', '*/10 * * * *', 'select public.pp_collect_site()');
select cron.schedule('pp-players', '*/30 * * * *', 'select public.pp_collect_players()');
select cron.schedule('pp-prices', '17 * * * *', 'select public.pp_collect_prices()');
select cron.schedule('pp-seed', '40 3 * * *', 'select public.pp_seed_tracked()');
select cron.schedule('pp-rollup', '20 0 * * *', 'select public.pp_rollup()');

-- 立即做一次轻量初始化（几秒）；在线人数与价格由定时任务在 1 小时内自动补齐
select public.pp_collect_site();
select public.pp_seed_tracked();

select job, ok, rows, ran_at from public.pp_runs order by ran_at desc limit 10;
