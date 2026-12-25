-- PlayPulse 03：增量功能（可重复执行；只新增对象，不删除、不修改任何现有数据）
-- 前提：01_schema.sql 与 02_collector.sql 已执行。整段粘贴到 SQL Editor → Run。

-- 1) 意见反馈：任何人可提交，只有你能在控制台查看
create table if not exists public.pp_feedback (
  id bigint generated always as identity primary key,
  kind text not null default 'idea' check (kind in ('idea', 'bug', 'data', 'other')),
  message text not null check (char_length(message) between 3 and 2000),
  page text check (char_length(page) <= 300),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.pp_feedback enable row level security;
revoke all on public.pp_feedback from anon, authenticated;
grant insert (kind, message, page) on public.pp_feedback to anon, authenticated;
drop policy if exists "anyone can send" on public.pp_feedback;
create policy "anyone can send" on public.pp_feedback for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));

-- 简单限流：全站 10 分钟内最多 20 条
create or replace function public.pp_feedback_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from pp_feedback where created_at > now() - interval '10 minutes') >= 20 then
    raise exception '提交过于频繁，请稍后再试';
  end if;
  return new;
end $$;
revoke execute on function public.pp_feedback_limit() from public, anon, authenticated;
drop trigger if exists pp_feedback_limit on public.pp_feedback;
create trigger pp_feedback_limit before insert on public.pp_feedback
  for each row execute function public.pp_feedback_limit();

-- 2) 全站在线的长期日汇总（原始数据只保留 60 天）
create table if not exists public.pp_site_daily (
  day date primary key,
  online_peak int not null,
  online_avg int not null,
  ingame_peak int not null
);
alter table public.pp_site_daily enable row level security;
revoke all on public.pp_site_daily from anon, authenticated;
grant select on public.pp_site_daily to anon, authenticated;
drop policy if exists "public read" on public.pp_site_daily;
create policy "public read" on public.pp_site_daily for select to anon, authenticated using (true);

create or replace function public.pp_rollup_site()
returns void language sql security definer set search_path = public as $$
  insert into pp_site_daily
  select (ts at time zone 'UTC')::date, max(online), round(avg(online))::int, max(ingame)
  from pp_site_stats group by 1
  on conflict (day) do update set
    online_peak = greatest(pp_site_daily.online_peak, excluded.online_peak),
    online_avg = excluded.online_avg,
    ingame_peak = greatest(pp_site_daily.ingame_peak, excluded.ingame_peak);
$$;
revoke execute on function public.pp_rollup_site() from public, anon, authenticated;
select cron.schedule('pp-site-daily', '50 23 * * *', 'select public.pp_rollup_site()');
select public.pp_rollup_site();

-- 3) 用户收藏的游戏立即进入高优先级采集
create or replace function public.pp_track_watched()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.appid > 0 and new.appid < 100000000 and (select count(*) from pp_tracked) < 5000 then
    insert into pp_tracked (appid, priority) values (new.appid, 90)
    on conflict (appid) do update set priority = greatest(pp_tracked.priority, 90);
  end if;
  return new;
end $$;
revoke execute on function public.pp_track_watched() from public, anon, authenticated;
drop trigger if exists pp_track_watched on public.pp_watchlist;
create trigger pp_track_watched after insert on public.pp_watchlist
  for each row execute function public.pp_track_watched();

-- 4) 增量页按时间范围读取在线样本
create index if not exists pp_player_counts_ts_idx on public.pp_player_counts (ts desc);

select '03 完成：反馈、长期在线汇总、收藏优先采集已就绪' as result;
