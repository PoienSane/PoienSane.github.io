-- PlayPulse 07：历史记录（观测峰值在线 / 记录最低价）
-- 前提：01、02 已执行（需要 pp_player_counts / pp_price_history）。在 Supabase → SQL Editor 整段粘贴运行。
-- 可重复执行，只新增对象，不删除任何数据。记录由触发器实时维护，不增加定时任务。

create table if not exists public.pp_records (
  appid int primary key,
  peak int,
  peak_at timestamptz,
  low_price int,
  low_at timestamptz,
  low_discount int,
  seen_higher boolean not null default false,   -- 见过比最低价更高的价格，才能说“史低”
  updated_at timestamptz not null default now()
);
create index if not exists pp_records_peak on public.pp_records (peak desc nulls last);

alter table public.pp_records enable row level security;
revoke all on public.pp_records from anon, authenticated;
grant select on public.pp_records to anon, authenticated;
drop policy if exists "public read" on public.pp_records;
create policy "public read" on public.pp_records for select to anon, authenticated using (true);

create or replace function public.pp_record_peak()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.players > 0 then
    insert into pp_records as r (appid, peak, peak_at) values (new.appid, new.players, new.ts)
    on conflict (appid) do update set peak = excluded.peak, peak_at = excluded.peak_at, updated_at = now()
    where r.peak is null or excluded.peak > r.peak;
  end if;
  return new;
end $$;

create or replace function public.pp_record_low()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.price > 0 then
    insert into pp_records as r (appid, low_price, low_at, low_discount) values (new.appid, new.price, new.ts, new.discount)
    on conflict (appid) do update set
      seen_higher = r.seen_higher or (r.low_price is not null and excluded.low_price <> r.low_price),
      low_at = case when r.low_price is null or excluded.low_price < r.low_price then excluded.low_at else r.low_at end,
      low_discount = case when r.low_price is null or excluded.low_price < r.low_price then excluded.low_discount else r.low_discount end,
      low_price = least(coalesce(r.low_price, excluded.low_price), excluded.low_price),
      updated_at = now();
  end if;
  return new;
end $$;

drop trigger if exists pp_record_peak on public.pp_player_counts;
create trigger pp_record_peak after insert on public.pp_player_counts for each row execute function public.pp_record_peak();
drop trigger if exists pp_record_low on public.pp_price_history;
create trigger pp_record_low after insert on public.pp_price_history for each row execute function public.pp_record_low();

revoke execute on function public.pp_record_peak(), public.pp_record_low() from public, anon, authenticated;

-- 用已经采到的数据回填
insert into public.pp_records as r (appid, peak, peak_at)
select distinct on (appid) appid, players, ts from (
  select appid, players, ts from public.pp_player_counts
  union all
  select appid, peak, day::timestamptz from public.pp_player_daily
) s where players > 0
order by appid, players desc, ts
on conflict (appid) do update set peak = excluded.peak, peak_at = excluded.peak_at, updated_at = now()
where r.peak is null or excluded.peak > r.peak;

with h as (
  select appid, min(price) as lo, max(price) as hi from public.pp_price_history where price > 0 group by appid
), first_low as (
  select distinct on (p.appid) p.appid, p.price, p.ts, p.discount, h.hi > h.lo as higher
  from public.pp_price_history p join h on h.appid = p.appid and p.price = h.lo
  order by p.appid, p.ts
)
insert into public.pp_records as r (appid, low_price, low_at, low_discount, seen_higher)
select appid, price, ts, discount, higher from first_low
on conflict (appid) do update set
  low_price = excluded.low_price, low_at = excluded.low_at, low_discount = excluded.low_discount,
  seen_higher = r.seen_higher or excluded.seen_higher, updated_at = now()
where r.low_price is null or excluded.low_price <= r.low_price;

select '07 完成：历史记录已启用' as result, count(*) as games from public.pp_records;
