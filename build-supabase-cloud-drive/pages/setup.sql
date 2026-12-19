-- Review in SQL Editor. No keys or data are overwritten on re-run.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists pan_private;
revoke all on schema pan_private from public,anon,authenticated;
create table if not exists pan_private.keys(role_name text primary key check(role_name in ('admin','guest')),digest text not null);
create table if not exists pan_private.sessions(user_id uuid primary key references auth.users(id) on delete cascade,role_name text,expires timestamptz,failures int not null default 0,blocked_until timestamptz);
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
alter table public.pan_files enable row level security;
revoke all on public.pan_files from public,anon,authenticated;
grant select,insert,update,delete on public.pan_files to authenticated;
insert into storage.buckets(id,name,public,file_size_limit) values('pan','pan',false,52428800) on conflict(id) do update set public=false;
-- Existing objects are intentionally not published automatically.
create or replace function public.app_health() returns text language sql stable security definer set search_path=pg_catalog as $$
 select case when exists(select from storage.buckets where id='pan' and not public) and (select count(*) from pan_private.keys)=2 then 'pan-ready' else 'pending' end
$$;
create or replace function public.pan_unlock(pass text) returns text language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare u uuid:=auth.uid(); s pan_private.sessions; r text;
begin
 if u is null or pass is null or octet_length(pass) not between 1 and 72 then return null;end if;
 insert into pan_private.sessions(user_id) values(u) on conflict do nothing;
 select * into s from pan_private.sessions where user_id=u for update;
 if s.blocked_until>now() then raise exception '尝试过多，请稍后再试'; end if;
 select role_name into r from pan_private.keys where crypt(pass,digest)=digest limit 1;
 if r is null then
 update pan_private.sessions set failures=failures+1,blocked_until=case when failures>=4 then now()+interval '5 minutes' end where user_id=u;
 else
 update pan_private.sessions set role_name=r,expires=now()+interval '8 hours',failures=0,blocked_until=null where user_id=u;
 end if;return r;
end $$;
create or replace function public.pan_role() returns text language sql stable security definer set search_path=pg_catalog as $$
 select role_name from pan_private.sessions where user_id=auth.uid() and expires>now()
$$;
-- Definer avoids recursive RLS. UNION terminates even when metadata contains a cycle.
create or replace function public.pan_visible(file_id uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 with recursive chain as (select id,parent,hidden,deleted from public.pan_files where id=file_id union select p.id,p.parent,p.hidden,p.deleted from public.pan_files p join chain c on p.id=c.parent)
 select public.pan_role()='guest' and coalesce(bool_and(not hidden and deleted is null) and bool_or(parent is null),false) from chain
$$;
create or replace function public.pan_read(object_path text) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(public.pan_role()='admin' or exists(select from public.pan_files f where f.hash=object_path and public.pan_visible(f.id)),false)
$$;
revoke execute on function public.pan_unlock(text),public.pan_role(),public.pan_visible(uuid),public.pan_read(text),public.app_health() from public,anon;
grant execute on function public.app_health() to anon,authenticated;
grant execute on function public.pan_unlock(text),public.pan_role(),public.pan_visible(uuid),public.pan_read(text) to authenticated;
drop policy if exists pan_admin on public.pan_files;
create policy pan_admin on public.pan_files for all to authenticated using ((select public.pan_role())='admin') with check ((select public.pan_role())='admin');
drop policy if exists pan_guest on public.pan_files;
create policy pan_guest on public.pan_files for select to authenticated using(public.pan_visible(id));
drop policy if exists "Allow all for pan" on storage.objects;
drop policy if exists pan_member on storage.objects;
create policy pan_member on storage.objects for all to authenticated using(bucket_id='pan' and public.pan_read(name)) with check(bucket_id='pan' and public.pan_role()='admin' and name ~ '^[a-f0-9]{64}$');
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
