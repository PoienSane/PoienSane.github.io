-- PlayPulse 04：意见反馈表 + 查询索引 + 偏好表维护
-- 可重复执行（幂等），不会删除任何已有数据，也不会影响 pp_ 之外的表。
-- 在 Supabase 控制台 → SQL Editor 里整段粘贴执行一次即可；脚本末尾会打印自检结果。
--
-- 为什么需要这一份：
--   1) 页面「设置 → 反馈」与「帮助 → 意见反馈」会把留言写进 pp_feedback，01/02 里没有这张表；
--   2) 详情页 / 动态页的查询都是「按 appid 取最近 N 条」，没有复合索引时数据量一大就会变慢；
--   3) pp_prefs 的 updated_at 由前端写入，补一个触发器兜底，避免旧客户端不更新导致同步时间失真。

-- ---------------------------------------------------------------------------
-- 1. 意见反馈
-- ---------------------------------------------------------------------------
create table if not exists public.pp_feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  kind text not null default 'other',            -- bug / idea / data / other（前端自由填写，这里只做长度约束）
  message text not null,
  page text,
  constraint pp_feedback_kind_len check (char_length(kind) between 1 and 40),
  constraint pp_feedback_msg_len check (char_length(message) between 1 and 2000),
  constraint pp_feedback_page_len check (page is null or char_length(page) <= 200)
);

create index if not exists pp_feedback_time on public.pp_feedback (created_at desc);

do $$
begin
  alter table public.pp_feedback enable row level security;

  -- 任何人都能提交（匿名也可以），但只能插入，不能回读别人的留言
  revoke all on public.pp_feedback from anon, authenticated;
  grant insert on public.pp_feedback to anon, authenticated;
  grant usage on sequence public.pp_feedback_id_seq to anon, authenticated;

  drop policy if exists "anyone can send feedback" on public.pp_feedback;
  create policy "anyone can send feedback" on public.pp_feedback
    for insert to anon, authenticated
    with check (char_length(message) between 1 and 2000);

  -- 登录用户可以看到自己发过的留言
  grant select on public.pp_feedback to authenticated;
  drop policy if exists "read own feedback" on public.pp_feedback;
  create policy "read own feedback" on public.pp_feedback
    for select to authenticated
    using (user_id = (select auth.uid()));
exception
  when undefined_object then null;   -- 序列名在极老版本里不同，忽略即可
end $$;

-- ---------------------------------------------------------------------------
-- 2. 复合索引：页面的常用查询都是「appid + 时间倒序」
-- ---------------------------------------------------------------------------
create index if not exists pp_player_counts_app on public.pp_player_counts (appid, ts desc);
create index if not exists pp_player_daily_app on public.pp_player_daily (appid, day desc);
create index if not exists pp_price_history_app on public.pp_price_history (appid, ts desc);
create index if not exists pp_price_history_ts on public.pp_price_history (ts desc);
create index if not exists pp_review_daily_app on public.pp_review_daily (appid, day desc);
create index if not exists pp_site_stats_ts on public.pp_site_stats (ts desc);
create index if not exists pp_runs_time on public.pp_runs (ran_at desc);
create index if not exists pp_tracked_priority on public.pp_tracked (priority desc, checked_at nulls first);

-- ---------------------------------------------------------------------------
-- 3. pp_prefs.updated_at 兜底
-- ---------------------------------------------------------------------------
create or replace function public.pp_touch_prefs()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists pp_prefs_touch on public.pp_prefs;
create trigger pp_prefs_touch
  before insert or update on public.pp_prefs
  for each row execute function public.pp_touch_prefs();

-- ---------------------------------------------------------------------------
-- 4. 自检：把关键对象是否就绪打印出来（全部为 true 即完成）
-- ---------------------------------------------------------------------------
select
  to_regclass('public.pp_feedback')                is not null as feedback_table,
  to_regclass('public.pp_feedback_time')           is not null as feedback_index,
  to_regclass('public.pp_player_counts_app')       is not null as player_index,
  to_regclass('public.pp_price_history_app')       is not null as price_index,
  to_regclass('public.pp_review_daily_app')        is not null as review_index,
  to_regprocedure('public.pp_status()')            is not null as rpc_status,
  to_regprocedure('public.pp_live(int,text)')      is not null as rpc_live,
  to_regprocedure('public.pp_weekhour(int)')       is not null as rpc_weekhour,
  '04 完成：反馈表、索引与触发器已就绪' as result;
