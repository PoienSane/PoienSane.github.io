-- Review in SQL Editor. No keys or data are overwritten on re-run.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists pan_private;
revoke all on schema pan_private from public,anon,authenticated;
create table if not exists pan_private.keys(role_name text primary key check(role_name in ('admin','guest')),digest text not null);
create table if not exists pan_private.sessions(user_id uuid primary key references auth.users(id) on delete cascade,role_name text,expires timestamptz,failures int not null default 0,blocked_until timestamptz,share_id uuid);
alter table pan_private.keys enable row level security;
alter table pan_private.sessions enable row level security;
revoke all on all tables in schema pan_private from public,anon,authenticated;
-- Local deployment hashes are inserted below; change both keys before public distribution.
insert into pan_private.keys values ('admin','$2a$11$uSYkpzCLGQG0srE15aDtAOPzbPNYijF7mvlb.dDT4tvEFlKZ.3Oru') on conflict do nothing;
insert into pan_private.keys values ('guest','$2a$11$/wviAxJd.5ggA/MBOm5Qv.aComfwnVCJkcBF4Gkf71s9ZQ/DfZ6I2') on conflict do nothing;
create table if not exists public.pan_files(
 id uuid primary key, parent uuid references public.pan_files(id) on delete cascade deferrable initially deferred,
 name text not null check(length(trim(name)) between 1 and 240 and name not in ('.','..') and name !~ '[/\\]'),
 folder boolean not null, hash text, size bigint not null default 0 check(size>=0),mime text not null default '',
 updated bigint not null, deleted bigint,hidden boolean not null default false,star boolean not null default false,
 note text not null default '',locked boolean not null default false,check(parent is distinct from id),check(folder=(hash is null))
);
create unique index if not exists pan_unique on public.pan_files(coalesce(parent,'00000000-0000-0000-0000-000000000000'::uuid),lower(name)) where deleted is null;
create index if not exists pan_hash on public.pan_files(hash);
create index if not exists pan_parent on public.pan_files(parent);
create table if not exists pan_private.shares(id uuid primary key default gen_random_uuid(),key_lookup text not null,key_digest text not null,created_by uuid references auth.users(id) on delete set null,created_at timestamptz not null default now(),expires_at timestamptz not null,download_limit int not null check(download_limit between 1 and 10000),downloads int not null default 0 check(downloads>=0),revoked_at timestamptz);
create unique index if not exists pan_share_key_lookup on pan_private.shares(key_lookup);
create table if not exists pan_private.share_files(share_id uuid not null references pan_private.shares(id) on delete cascade,file_id uuid not null references public.pan_files(id) on delete cascade,primary key(share_id,file_id));
alter table pan_private.sessions add column if not exists share_id uuid;
alter table pan_private.sessions enable row level security;
alter table pan_private.shares enable row level security;
alter table pan_private.share_files enable row level security;
revoke all on all tables in schema pan_private from public,anon,authenticated;
alter table public.pan_files enable row level security;
revoke all on public.pan_files from public,anon,authenticated;
grant select,insert,update,delete on public.pan_files to authenticated;
insert into storage.buckets(id,name,public,file_size_limit) values('pan','pan',false,52428800) on conflict(id) do update set public=false;
-- Existing objects are intentionally not published automatically.
create or replace function public.app_health() returns text language sql stable security definer set search_path=pg_catalog as $$
 select case when exists(select from storage.buckets where id='pan' and not public) and (select count(*) from pan_private.keys)=2 and to_regclass('pan_private.shares') is not null and to_regprocedure('public.pan_create_share(uuid[],integer,integer)') is not null then 'pan-ready' else 'pending' end
$$;
create or replace function public.pan_unlock(pass text) returns text language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare u uuid:=auth.uid(); s pan_private.sessions; r text; sid uuid;
begin
 if u is null or pass is null or octet_length(pass) not between 1 and 72 then return null;end if;
 insert into pan_private.sessions(user_id) values(u) on conflict do nothing;
 select * into s from pan_private.sessions where user_id=u for update;
 if s.blocked_until>now() then raise exception '尝试过多，请稍后再试'; end if;
 select role_name into r from pan_private.keys where crypt(pass,digest)=digest limit 1;
 if r is null then
  select id into sid from pan_private.shares where key_lookup=encode(digest(pass,'sha256'),'hex') and revoked_at is null and expires_at>now() and downloads<download_limit and crypt(pass,key_digest)=key_digest limit 1;
  if sid is not null then r:='share'; end if;
 end if;
 if r is null then
  update pan_private.sessions set failures=failures+1,blocked_until=case when failures>=4 then now()+interval '5 minutes' end,role_name=null,share_id=null,expires=null where user_id=u;
 else
  update pan_private.sessions set role_name=r,share_id=case when r='share' then sid else null end,expires=case when r='share' then (select expires_at from pan_private.shares where id=sid) else now()+interval '8 hours' end,failures=0,blocked_until=null where user_id=u;
 end if;return r;
end $$;
create or replace function public.pan_role() returns text language sql stable security definer set search_path=pg_catalog as $$
 select s.role_name from pan_private.sessions s left join pan_private.shares sh on sh.id=s.share_id where s.user_id=auth.uid() and s.expires>now() and (s.role_name<>'share' or (sh.id is not null and sh.revoked_at is null and sh.expires_at>now() and sh.downloads<sh.download_limit))
$$;
-- Definer avoids recursive RLS. UNION terminates even when metadata contains a cycle.
create or replace function public.pan_visible(file_id uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 with recursive chain as (select id,parent,hidden,deleted from public.pan_files where id=file_id union select p.id,p.parent,p.hidden,p.deleted from public.pan_files p join chain c on p.id=c.parent)
 select coalesce(
  public.pan_role()='admin'
  or (public.pan_role()='guest' and bool_and(not hidden and deleted is null) and bool_or(parent is null))
  or (public.pan_role()='share' and bool_and(not hidden and deleted is null) and exists(select from pan_private.sessions s join pan_private.share_files sf on sf.share_id=s.share_id join chain c on c.id=sf.file_id where s.user_id=auth.uid())),false
 ) from chain
$$;
create or replace function public.pan_can_read(object_path text) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(public.pan_role()='admin' or exists(select from public.pan_files f where f.hash=object_path and public.pan_visible(f.id)),false)
$$;
create or replace function public.pan_read(object_path text) returns boolean language plpgsql volatile security definer set search_path=pg_catalog as $$
declare u uuid:=auth.uid(); sid uuid; fid uuid;
begin
 if public.pan_role()='admin' then return exists(select from public.pan_files f where f.hash=object_path); end if;
 if public.pan_role()='share' then
  select s.share_id into sid from pan_private.sessions s where s.user_id=u;
  select f.id into fid from public.pan_files f where f.hash=object_path and public.pan_visible(f.id) limit 1;
  if fid is null then return false; end if;
  update pan_private.shares sh set downloads=downloads+1 where sh.id=sid and sh.revoked_at is null and sh.expires_at>now() and sh.downloads<sh.download_limit;
  return found;
 end if;
 return coalesce(exists(select from public.pan_files f where f.hash=object_path and public.pan_visible(f.id)),false);
end $$;
create or replace function public.pan_create_share(file_ids uuid[],valid_hours integer,max_downloads integer) returns table(access_key text,share_id uuid,expires_at timestamptz) language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare k text; sid uuid; expiry timestamptz:=now()+make_interval(hours=>valid_hours);
begin
 if public.pan_role() is distinct from 'admin' then raise exception '仅管理员可创建限时分享'; end if;
 if file_ids is null or cardinality(file_ids) not between 1 and 100 or valid_hours is null or valid_hours not between 1 and 720 or max_downloads is null or max_downloads not between 1 and 10000 then raise exception '分享设置无效'; end if;
 if (select count(distinct id) from public.pan_files where id=any(file_ids) and deleted is null)<>cardinality(file_ids) then raise exception '选中的文件不存在或已删除'; end if;
 loop
  k:=substr(translate(encode(gen_random_bytes(8),'base64'),'+/=','xyz'),1,8);
  exit when not exists(select from pan_private.shares where key_lookup=encode(digest(k,'sha256'),'hex'));
 end loop;
 insert into pan_private.shares(key_lookup,key_digest,created_by,expires_at,download_limit) values(encode(digest(k,'sha256'),'hex'),crypt(k,gen_salt('bf',11)),auth.uid(),expiry,max_downloads) returning id into sid;
 insert into pan_private.share_files(share_id,file_id) select sid,distinct_ids.id from (select distinct unnest(file_ids) as id) distinct_ids;
 return query select k,sid,expiry;
end $$;
revoke execute on function public.pan_unlock(text),public.pan_role(),public.pan_visible(uuid),public.pan_can_read(text),public.pan_read(text),public.pan_create_share(uuid[],integer,integer),public.app_health() from public,anon;
grant execute on function public.app_health() to anon,authenticated;
grant execute on function public.pan_unlock(text),public.pan_role(),public.pan_visible(uuid),public.pan_can_read(text),public.pan_read(text),public.pan_create_share(uuid[],integer,integer) to authenticated;
drop policy if exists pan_admin on public.pan_files;
create policy pan_admin on public.pan_files for all to authenticated using ((select public.pan_role())='admin') with check ((select public.pan_role())='admin');
drop policy if exists pan_guest on public.pan_files;
create policy pan_guest on public.pan_files for select to authenticated using(public.pan_visible(id));
drop policy if exists pan_files_private_scope on public.pan_files;
create policy pan_files_private_scope on public.pan_files as restrictive for select to authenticated using(public.pan_role()='admin' or public.pan_visible(id));
drop policy if exists pan_files_private_insert on public.pan_files;
create policy pan_files_private_insert on public.pan_files as restrictive for insert to authenticated with check(public.pan_role()='admin');
drop policy if exists pan_files_private_update on public.pan_files;
create policy pan_files_private_update on public.pan_files as restrictive for update to authenticated using(public.pan_role()='admin') with check(public.pan_role()='admin');
drop policy if exists pan_files_private_delete on public.pan_files;
create policy pan_files_private_delete on public.pan_files as restrictive for delete to authenticated using(public.pan_role()='admin');
drop policy if exists "Allow all for pan" on storage.objects;
drop policy if exists pan_member on storage.objects;
create policy pan_member on storage.objects for all to authenticated using(bucket_id='pan' and public.pan_can_read(name)) with check(bucket_id='pan' and public.pan_role()='admin' and name ~ '^[a-f0-9]{64}$');
-- Restrictive policies prevent older broad policies from exposing the bucket.
drop policy if exists pan_no_anon on storage.objects;
create policy pan_no_anon on storage.objects as restrictive for all to anon using(bucket_id<>'pan') with check(bucket_id<>'pan');
drop policy if exists pan_private_reads on storage.objects;
create policy pan_private_reads on storage.objects as restrictive for select to authenticated using(bucket_id<>'pan' or public.pan_read(name));
drop policy if exists pan_private_writes on storage.objects;
create policy pan_private_writes on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'pan' or (public.pan_role()='admin' and name ~ '^[a-f0-9]{64}$'));
drop policy if exists pan_private_changes on storage.objects;
create policy pan_private_changes on storage.objects as restrictive for update to authenticated using(bucket_id<>'pan' or public.pan_role()='admin') with check(bucket_id<>'pan' or public.pan_role()='admin');
drop policy if exists pan_private_removal on storage.objects;
create policy pan_private_removal on storage.objects as restrictive for delete to authenticated using(bucket_id<>'pan' or public.pan_role()='admin');
do $$begin
 if exists(select from pg_publication where pubname='supabase_realtime') and not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='pan_files') then
  alter publication supabase_realtime add table public.pan_files;
 end if;
end$$;
notify pgrst,'reload schema';
commit;
