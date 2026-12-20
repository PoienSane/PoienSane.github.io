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
-- Limited, expiring guest upload keys. The additional migration is safe to re-run.
create table if not exists pan_private.upload_keys(
 id uuid primary key default gen_random_uuid(),
 key_lookup text not null unique,
 key_digest text not null,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 file_limit integer not null check(file_limit between 1 and 10000),
 revoked_at timestamptz
);
create table if not exists pan_private.incoming_files(
 id uuid primary key,
 upload_id uuid not null references pan_private.upload_keys(id) on delete cascade,
 object_path text not null check(object_path ~ '^[a-f0-9]{64}$'),
 file_id uuid references public.pan_files(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists pan_incoming_upload on pan_private.incoming_files(upload_id);
alter table pan_private.sessions add column if not exists upload_id uuid;
alter table pan_private.upload_keys enable row level security;
alter table pan_private.incoming_files enable row level security;
revoke all on all tables in schema pan_private from public,anon,authenticated;

create or replace function public.pan_create_upload_key(valid_hours integer,max_files integer)
returns table(access_key text,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare k text; raw bytea; alphabet constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; expiry timestamptz;
begin
 if public.pan_role() is distinct from 'admin' then raise exception '仅管理员可以创建访客上传 Key'; end if;
 if valid_hours is null or valid_hours not between 1 and 720 or max_files is null or max_files not between 1 and 10000 then raise exception '上传 Key 设置无效'; end if;
 expiry:=now()+make_interval(hours=>valid_hours);
 loop
  raw:=gen_random_bytes(8); k:='';
  for i in 0..7 loop k:=k||substr(alphabet,(get_byte(raw,i)%32)+1,1); end loop;
  exit when not exists(select from pan_private.upload_keys where key_lookup=encode(digest(k,'sha256'),'hex'))
    and not exists(select from pan_private.shares where key_lookup=encode(digest(k,'sha256'),'hex'));
 end loop;
 insert into pan_private.upload_keys(key_lookup,key_digest,created_by,expires_at,file_limit)
 values(encode(digest(k,'sha256'),'hex'),crypt(k,gen_salt('bf',11)),auth.uid(),expiry,max_files);
 return query select k,expiry;
end $$;

create or replace function public.pan_reserve_upload(object_path text,request_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare u uuid:=auth.uid(); upload_token uuid; max_files integer; used_files integer;
begin
 if u is null or object_path is null or object_path !~ '^[a-f0-9]{64}$' or request_id is null then raise exception '上传请求无效'; end if;
 select s.upload_id into upload_token from pan_private.sessions s where s.user_id=u and s.role_name='upload' and s.expires>now();
 if upload_token is null then raise exception '上传 Key 已过期或无效，请重新输入'; end if;
 select k.file_limit into max_files from pan_private.upload_keys k where k.id=upload_token and k.revoked_at is null and k.expires_at>now() for update;
 if max_files is null then raise exception '上传 Key 已过期或已撤销'; end if;
 if exists(select from pan_private.incoming_files f where f.id=request_id) then
  if exists(select from pan_private.incoming_files f where f.id=request_id and f.upload_id=upload_token and f.object_path=pan_reserve_upload.object_path) then return true; end if;
  raise exception '上传重试标识冲突';
 end if;
 select count(*) into used_files from pan_private.incoming_files f where f.upload_id=upload_token;
 if used_files>=max_files then raise exception '此访客上传 Key 的文件数量已用完'; end if;
 insert into pan_private.incoming_files(id,upload_id,object_path) values(request_id,upload_token,object_path);
 return true;
end $$;

create or replace function public.pan_upload_can_write(object_path text)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(exists(
  select from pan_private.sessions s
  join pan_private.upload_keys k on k.id=s.upload_id
  join pan_private.incoming_files f on f.upload_id=k.id and f.object_path=pan_upload_can_write.object_path
  where s.user_id=auth.uid() and s.role_name='upload' and s.expires>now()
    and k.revoked_at is null and k.expires_at>now()
 ),false)
$$;

create or replace function public.pan_register_upload(object_path text,request_id uuid,display_name text,object_size bigint,object_mime text default '')
returns uuid language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare u uuid:=auth.uid(); upload_token uuid; entry pan_private.incoming_files; key_expiry timestamptz;
 inbox_id constant uuid:='ffffffff-ffff-4fff-8fff-ffffffffffff'; inbox_name text; file_name text; file_id uuid; actual_size bigint; n integer:=1;
begin
 if u is null or object_path is null or object_path !~ '^[a-f0-9]{64}$' or request_id is null then raise exception '上传请求无效'; end if;
 if display_name is null or length(trim(display_name)) not between 1 and 240 or display_name in ('.','..') or display_name ~ '[/\\]' then raise exception '文件名无效'; end if;
 if object_size is null or object_size<0 or object_size>52428800 then raise exception '单个文件上限为 50 MiB'; end if;
 if object_mime is null or length(object_mime)>255 then raise exception '文件类型信息无效'; end if;
 select s.upload_id into upload_token from pan_private.sessions s where s.user_id=u and s.role_name='upload' and s.expires>now();
 if upload_token is null then raise exception '上传 Key 已过期或无效'; end if;
 select k.expires_at into key_expiry from pan_private.upload_keys k where k.id=upload_token and k.revoked_at is null and k.expires_at>now() for update;
 if key_expiry is null then raise exception '上传 Key 已过期或已撤销'; end if;
 select * into entry from pan_private.incoming_files f where f.id=request_id and f.upload_id=upload_token and f.object_path=pan_register_upload.object_path for update;
 if not found then raise exception '未找到此文件的有效上传额度'; end if;
 if entry.file_id is not null then return entry.file_id; end if;
 select coalesce((o.metadata->>'size')::bigint,object_size) into actual_size from storage.objects o where o.bucket_id='pan' and o.name=object_path;
 if not found then raise exception '云端文件尚未上传完成，请重试'; end if;
 if actual_size<>object_size then raise exception '云端文件大小校验失败，请重试'; end if;
 if not exists(select from public.pan_files f where f.id=inbox_id) then
  inbox_name:='访客文件';
  loop
   begin
    insert into public.pan_files(id,name,parent,folder,hash,size,mime,updated,deleted,hidden,star,note,locked)
    values(inbox_id,inbox_name,null,true,null,0,'',floor(extract(epoch from clock_timestamp())*1000)::bigint,null,false,false,'',false);
    exit;
   exception when unique_violation then
    n:=n+1; inbox_name:='访客文件 ('||n::text||')';
    if n>100 then raise exception '无法创建访客文件夹，请管理员检查根目录同名项目'; end if;
   end;
  end loop;
 else
  if not exists(select from public.pan_files f where f.id=inbox_id and f.folder and f.parent is null) then raise exception '访客文件夹状态异常，请管理员检查'; end if;
 end if;
 file_name:=display_name;
 n:=1;
 loop
  begin
   file_id:=gen_random_uuid();
   insert into public.pan_files(id,name,parent,folder,hash,size,mime,updated,deleted,hidden,star,note,locked)
   values(file_id,file_name,inbox_id,false,object_path,object_size,object_mime,floor(extract(epoch from clock_timestamp())*1000)::bigint,null,false,false,'',false);
   exit;
  exception when unique_violation then
   n:=n+1; file_name:=left(display_name,220)||' ('||n::text||')';
   if n>1000 then raise exception '访客文件夹中重名文件过多'; end if;
  end;
 end loop;
 update pan_private.incoming_files set file_id=pan_register_upload.file_id where id=request_id;
 return file_id;
end $$;

create or replace function public.pan_cancel_upload(request_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=auth.uid(); upload_token uuid; object_path text;
begin
 select s.upload_id into upload_token from pan_private.sessions s where s.user_id=u and s.role_name='upload';
 if upload_token is null then return false; end if;
 select f.object_path into object_path from pan_private.incoming_files f where f.id=request_id and f.upload_id=upload_token and f.file_id is null;
 if object_path is null or exists(select from storage.objects o where o.bucket_id='pan' and o.name=object_path) then return false; end if;
 delete from pan_private.incoming_files where id=request_id and upload_id=upload_token and file_id is null;
 return found;
end $$;

create or replace function public.pan_unlock(pass text) returns text language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare u uuid:=auth.uid(); s pan_private.sessions; r text; sid uuid; iid uuid;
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
  select k.id into iid from pan_private.upload_keys k where k.key_lookup=encode(digest(pass,'sha256'),'hex') and k.revoked_at is null and k.expires_at>now() and crypt(pass,k.key_digest)=k.key_digest and (select count(*) from pan_private.incoming_files f where f.upload_id=k.id)<k.file_limit limit 1;
  if iid is not null then r:='upload'; end if;
 end if;
 if r is null then
  update pan_private.sessions set failures=failures+1,blocked_until=case when failures>=4 then now()+interval '5 minutes' end,role_name=null,share_id=null,upload_id=null,expires=null where user_id=u;
 else
  update pan_private.sessions set role_name=r,share_id=case when r='share' then sid else null end,upload_id=case when r='upload' then iid else null end,expires=case when r='share' then (select expires_at from pan_private.shares where id=sid) when r='upload' then (select expires_at from pan_private.upload_keys where id=iid) else now()+interval '8 hours' end,failures=0,blocked_until=null where user_id=u;
 end if;return r;
end $$;

create or replace function public.pan_role() returns text language sql stable security definer set search_path=pg_catalog as $$
 select s.role_name from pan_private.sessions s left join pan_private.shares sh on sh.id=s.share_id left join pan_private.upload_keys uk on uk.id=s.upload_id where s.user_id=auth.uid() and s.expires>now() and (s.role_name not in ('share','upload') or (s.role_name='share' and sh.id is not null and sh.revoked_at is null and sh.expires_at>now() and sh.downloads<sh.download_limit) or (s.role_name='upload' and uk.id is not null and uk.revoked_at is null and uk.expires_at>now() and (select count(*) from pan_private.incoming_files f where f.upload_id=uk.id)<uk.file_limit))
$$;
create or replace function public.pan_visible(file_id uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 with recursive chain as (select id,parent,hidden,deleted from public.pan_files where id=file_id union select p.id,p.parent,p.hidden,p.deleted from public.pan_files p join chain c on p.id=c.parent)
 select coalesce(
  public.pan_role()='admin'
  or (public.pan_role()='guest' and bool_and(not hidden and deleted is null) and bool_or(parent is null) and not exists(select from chain where id='ffffffff-ffff-4fff-8fff-ffffffffffff'::uuid))
  or (public.pan_role()='share' and bool_and(not hidden and deleted is null) and exists(select from pan_private.sessions s join pan_private.share_files sf on sf.share_id=s.share_id join chain c on c.id=sf.file_id where s.user_id=auth.uid())),false
 ) from chain
$$;
create or replace function public.app_health() returns text language sql stable security definer set search_path=pg_catalog as $$
 select case when exists(select from storage.buckets where id='pan' and not public)
   and (select count(*) from pan_private.keys)=2
   and to_regclass('pan_private.shares') is not null
   and to_regprocedure('public.pan_create_share(uuid[],integer,integer)') is not null
   and to_regprocedure('public.pan_create_upload_key(integer,integer)') is not null
   and to_regprocedure('public.pan_reserve_upload(text,uuid)') is not null
   and to_regprocedure('public.pan_register_upload(text,uuid,text,bigint,text)') is not null
   then 'pan-ready' else 'pending' end
$$;
drop policy if exists pan_member on storage.objects;
create policy pan_member on storage.objects for all to authenticated
 using(bucket_id='pan' and public.pan_can_read(name))
 with check(bucket_id='pan' and ((public.pan_role()='admin' and name ~ '^[a-f0-9]{64}$') or (public.pan_upload_can_write(name) and name ~ '^[a-f0-9]{64}$')));
drop policy if exists pan_private_writes on storage.objects;
create policy pan_private_writes on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'pan' or (public.pan_role()='admin' and name ~ '^[a-f0-9]{64}$') or (public.pan_upload_can_write(name) and name ~ '^[a-f0-9]{64}$'));
revoke execute on function public.pan_create_upload_key(integer,integer),public.pan_reserve_upload(text,uuid),public.pan_register_upload(text,uuid,text,bigint,text),public.pan_upload_can_write(text),public.pan_cancel_upload(uuid) from public,anon;
grant execute on function public.pan_create_upload_key(integer,integer),public.pan_reserve_upload(text,uuid),public.pan_register_upload(text,uuid,text,bigint,text),public.pan_upload_can_write(text),public.pan_cancel_upload(uuid) to authenticated;
grant execute on function public.pan_unlock(text),public.pan_role(),public.pan_visible(uuid),public.pan_can_read(text),public.pan_read(text) to authenticated;
grant execute on function public.app_health() to anon,authenticated;
-- Limited guest upload keys and explicit, single-use download authorization. Safe to re-run.
create table if not exists pan_private.upload_keys(
 id uuid primary key default gen_random_uuid(),
 key_lookup text not null unique,
 key_digest text not null,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 file_limit integer not null check(file_limit between 1 and 10000),
 revoked_at timestamptz
);
create table if not exists pan_private.incoming_files(
 id uuid primary key,
 upload_id uuid not null references pan_private.upload_keys(id) on delete cascade,
 object_path text not null check(object_path ~ '^[a-f0-9]{64}$'),
 file_id uuid references public.pan_files(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists pan_incoming_upload on pan_private.incoming_files(upload_id);
alter table pan_private.sessions add column if not exists upload_id uuid;
alter table pan_private.sessions add column if not exists download_path text;
alter table pan_private.sessions add column if not exists download_expires timestamptz;
alter table pan_private.upload_keys enable row level security;
alter table pan_private.incoming_files enable row level security;
revoke all on all tables in schema pan_private from public,anon,authenticated;

create or replace function public.pan_create_upload_key(valid_hours integer,max_files integer)
returns table(access_key text,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare k text; raw bytea; alphabet constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; expiry timestamptz;
begin
 if public.pan_role() is distinct from 'admin' then raise exception '仅管理员可以创建访客上传 Key'; end if;
 if valid_hours is null or valid_hours not between 1 and 720 or max_files is null or max_files not between 1 and 10000 then raise exception '上传 Key 设置无效'; end if;
 expiry:=now()+make_interval(hours=>valid_hours);
 loop
  raw:=gen_random_bytes(8); k:='';
  for i in 0..7 loop k:=k||substr(alphabet,(get_byte(raw,i)%32)+1,1); end loop;
  exit when not exists(select from pan_private.upload_keys where key_lookup=encode(digest(k,'sha256'),'hex'))
    and not exists(select from pan_private.shares where key_lookup=encode(digest(k,'sha256'),'hex'));
 end loop;
 insert into pan_private.upload_keys(key_lookup,key_digest,created_by,expires_at,file_limit)
 values(encode(digest(k,'sha256'),'hex'),crypt(k,gen_salt('bf',11)),auth.uid(),expiry,max_files);
 return query select k,expiry;
end $$;

create or replace function public.pan_reserve_upload(object_path text,request_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare u uuid:=auth.uid(); upload_token uuid; max_files integer; used_files integer;
begin
 if u is null or object_path is null or object_path !~ '^[a-f0-9]{64}$' or request_id is null then raise exception '上传请求无效'; end if;
 select s.upload_id into upload_token from pan_private.sessions s where s.user_id=u and s.role_name='upload' and s.expires>now();
 if upload_token is null then raise exception '上传 Key 已过期或无效，请重新输入'; end if;
 select k.file_limit into max_files from pan_private.upload_keys k where k.id=upload_token and k.revoked_at is null and k.expires_at>now() for update;
 if max_files is null then raise exception '上传 Key 已过期或已撤销'; end if;
 if exists(select from pan_private.incoming_files f where f.id=request_id) then
  if exists(select from pan_private.incoming_files f where f.id=request_id and f.upload_id=upload_token and f.object_path=pan_reserve_upload.object_path) then return true; end if;
  raise exception '上传重试标识冲突';
 end if;
 select count(*) into used_files from pan_private.incoming_files f where f.upload_id=upload_token;
 if used_files>=max_files then raise exception '此访客上传 Key 的文件数量已用完'; end if;
 insert into pan_private.incoming_files(id,upload_id,object_path) values(request_id,upload_token,object_path);
 return true;
end $$;

create or replace function public.pan_upload_can_write(object_path text)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(exists(
  select from pan_private.sessions s
  join pan_private.upload_keys k on k.id=s.upload_id
  join pan_private.incoming_files f on f.upload_id=k.id and f.object_path=pan_upload_can_write.object_path
  where s.user_id=auth.uid() and s.role_name='upload' and s.expires>now()
    and k.revoked_at is null and k.expires_at>now()
 ),false)
$$;

create or replace function public.pan_register_upload(object_path text,request_id uuid,display_name text,object_size bigint,object_mime text default '')
returns uuid language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare u uuid:=auth.uid(); upload_token uuid; entry pan_private.incoming_files; key_expiry timestamptz;
 inbox_id constant uuid:='ffffffff-ffff-4fff-8fff-ffffffffffff'; inbox_name text; file_name text; new_file_id uuid; actual_size bigint; n integer:=1;
begin
 if u is null or object_path is null or object_path !~ '^[a-f0-9]{64}$' or request_id is null then raise exception '上传请求无效'; end if;
 if display_name is null or length(trim(display_name)) not between 1 and 240 or display_name in ('.','..') or display_name ~ '[/\\]' then raise exception '文件名无效'; end if;
 if object_size is null or object_size<0 or object_size>52428800 then raise exception '单个文件上限为 50 MiB'; end if;
 if object_mime is null or length(object_mime)>255 then raise exception '文件类型信息无效'; end if;
 select s.upload_id into upload_token from pan_private.sessions s where s.user_id=u and s.role_name='upload' and s.expires>now();
 if upload_token is null then raise exception '上传 Key 已过期或无效'; end if;
 select k.expires_at into key_expiry from pan_private.upload_keys k where k.id=upload_token and k.revoked_at is null and k.expires_at>now() for update;
 if key_expiry is null then raise exception '上传 Key 已过期或已撤销'; end if;
 select * into entry from pan_private.incoming_files f where f.id=request_id and f.upload_id=upload_token and f.object_path=pan_register_upload.object_path for update;
 if not found then raise exception '未找到此文件的有效上传额度'; end if;
 if entry.file_id is not null then return entry.file_id; end if;
 select coalesce((o.metadata->>'size')::bigint,object_size) into actual_size from storage.objects o where o.bucket_id='pan' and o.name=object_path;
 if not found then raise exception '云端文件尚未上传完成，请重试'; end if;
 if actual_size<>object_size then raise exception '云端文件大小校验失败，请重试'; end if;
 if not exists(select from public.pan_files f where f.id=inbox_id) then
  inbox_name:='访客文件';
  loop
   begin
    insert into public.pan_files(id,name,parent,folder,hash,size,mime,updated,deleted,hidden,star,note,locked)
    values(inbox_id,inbox_name,null,true,null,0,'',floor(extract(epoch from clock_timestamp())*1000)::bigint,null,false,false,'',false);
    exit;
   exception when unique_violation then
    n:=n+1; inbox_name:='访客文件 ('||n::text||')';
    if n>100 then raise exception '无法创建访客文件夹，请管理员检查根目录同名项目'; end if;
   end;
  end loop;
 else
  if not exists(select from public.pan_files f where f.id=inbox_id and f.folder and f.parent is null) then raise exception '访客文件夹状态异常，请管理员检查'; end if;
 end if;
 file_name:=display_name;
 n:=1;
 loop
  begin
   new_file_id:=gen_random_uuid();
   insert into public.pan_files(id,name,parent,folder,hash,size,mime,updated,deleted,hidden,star,note,locked)
   values(new_file_id,file_name,inbox_id,false,object_path,object_size,object_mime,floor(extract(epoch from clock_timestamp())*1000)::bigint,null,false,false,'',false);
   exit;
  exception when unique_violation then
   n:=n+1; file_name:=left(display_name,220)||' ('||n::text||')';
   if n>1000 then raise exception '访客文件夹中重名文件过多'; end if;
  end;
 end loop;
 update pan_private.incoming_files set file_id=new_file_id where id=request_id;
 return new_file_id;
end $$;

create or replace function public.pan_cancel_upload(request_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=auth.uid(); upload_token uuid; object_path text;
begin
 select s.upload_id into upload_token from pan_private.sessions s where s.user_id=u and s.role_name='upload';
 if upload_token is null then return false; end if;
 select f.object_path into object_path from pan_private.incoming_files f where f.id=request_id and f.upload_id=upload_token and f.file_id is null;
 if object_path is null or exists(select from storage.objects o where o.bucket_id='pan' and o.name=object_path) then return false; end if;
 delete from pan_private.incoming_files where id=request_id and upload_id=upload_token and file_id is null;
 return found;
end $$;

create or replace function public.pan_share_path_allowed(target_share uuid,target_path text)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
 with recursive chain as (
  select f.id,f.parent,f.hidden,f.deleted from public.pan_files f where f.hash=$2
  union
  select p.id,p.parent,p.hidden,p.deleted from public.pan_files p join chain c on p.id=c.parent
 )
 select coalesce(bool_and(not c.hidden and c.deleted is null) and bool_or(sf.file_id is not null),false)
 from chain c left join pan_private.share_files sf on sf.share_id=$1 and sf.file_id=c.id
$$;

create or replace function public.pan_authorize_download(object_path text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=auth.uid(); s pan_private.sessions; sh pan_private.shares;
begin
 if u is null or object_path is null or object_path !~ '^[a-f0-9]{64}$' then raise exception '下载请求无效'; end if;
 select * into s from pan_private.sessions where user_id=u for update;
 if s.role_name<>'share' or s.expires<=now() or s.share_id is null then raise exception '分享 Key 已过期或无效'; end if;
 select * into sh from pan_private.shares where id=s.share_id for update;
 if sh.id is null or sh.revoked_at is not null or sh.expires_at<=now() or sh.downloads>=sh.download_limit then raise exception '分享 Key 已过期或下载额度已用尽'; end if;
 if not exists(select from public.pan_files f where f.hash=object_path and public.pan_visible(f.id)) then raise exception '该文件不在此分享 Key 的授权范围内'; end if;
 update pan_private.shares set downloads=downloads+1 where id=sh.id and downloads<download_limit;
 if not found then raise exception '分享 Key 的下载额度已用尽'; end if;
 update pan_private.sessions set download_path=object_path,download_expires=now()+interval '5 minutes' where user_id=u;
 return true;
end $$;

create or replace function public.pan_finish_download(object_path text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
 update pan_private.sessions set download_path=null,download_expires=null
 where user_id=auth.uid() and role_name='share' and download_path=object_path;
 return found;
end $$;

create or replace function public.pan_read(object_path text) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(
  (public.pan_role()='admin' and exists(select from public.pan_files f where f.hash=$1))
  or (public.pan_role()='guest' and exists(select from public.pan_files f where f.hash=$1 and public.pan_visible(f.id)))
  or exists(
    select from pan_private.sessions s join pan_private.shares sh on sh.id=s.share_id
    where s.user_id=auth.uid() and s.role_name='share' and s.expires>now()
      and s.download_path=$1 and s.download_expires>now()
      and sh.revoked_at is null and sh.expires_at>now() and sh.downloads<=sh.download_limit
      and public.pan_share_path_allowed(sh.id,$1)
  ),false
 )
$$;
create or replace function public.pan_can_read(object_path text) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select public.pan_read($1)
$$;

create or replace function public.pan_unlock(pass text) returns text language plpgsql security definer set search_path=pg_catalog,extensions as $$
declare u uuid:=auth.uid(); s pan_private.sessions; r text; sid uuid; iid uuid;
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
  select k.id into iid from pan_private.upload_keys k where k.key_lookup=encode(digest(pass,'sha256'),'hex') and k.revoked_at is null and k.expires_at>now() and crypt(pass,k.key_digest)=k.key_digest and (select count(*) from pan_private.incoming_files f where f.upload_id=k.id)<k.file_limit limit 1;
  if iid is not null then r:='upload'; end if;
 end if;
 if r is null then
  update pan_private.sessions set failures=failures+1,blocked_until=case when failures>=4 then now()+interval '5 minutes' end,role_name=null,share_id=null,upload_id=null,download_path=null,download_expires=null,expires=null where user_id=u;
 else
  update pan_private.sessions set role_name=r,share_id=case when r='share' then sid else null end,upload_id=case when r='upload' then iid else null end,download_path=null,download_expires=null,expires=case when r='share' then (select expires_at from pan_private.shares where id=sid) when r='upload' then (select expires_at from pan_private.upload_keys where id=iid) else now()+interval '8 hours' end,failures=0,blocked_until=null where user_id=u;
 end if;return r;
end $$;

create or replace function public.pan_role() returns text language sql stable security definer set search_path=pg_catalog as $$
 select s.role_name from pan_private.sessions s left join pan_private.shares sh on sh.id=s.share_id left join pan_private.upload_keys uk on uk.id=s.upload_id where s.user_id=auth.uid() and s.expires>now() and (s.role_name not in ('share','upload') or (s.role_name='share' and sh.id is not null and sh.revoked_at is null and sh.expires_at>now() and sh.downloads<sh.download_limit) or (s.role_name='upload' and uk.id is not null and uk.revoked_at is null and uk.expires_at>now() and (select count(*) from pan_private.incoming_files f where f.upload_id=uk.id)<uk.file_limit))
$$;
create or replace function public.pan_visible(file_id uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 with recursive chain as (select id,parent,hidden,deleted from public.pan_files where id=file_id union select p.id,p.parent,p.hidden,p.deleted from public.pan_files p join chain c on p.id=c.parent)
 select coalesce(
  public.pan_role()='admin'
  or (public.pan_role()='guest' and bool_and(not hidden and deleted is null) and bool_or(parent is null) and not exists(select from chain where id='ffffffff-ffff-4fff-8fff-ffffffffffff'::uuid))
  or (public.pan_role()='share' and bool_and(not hidden and deleted is null) and exists(select from pan_private.sessions s join pan_private.share_files sf on sf.share_id=s.share_id join chain c on c.id=sf.file_id where s.user_id=auth.uid())),false
 ) from chain
$$;
create or replace function public.app_health() returns text language sql stable security definer set search_path=pg_catalog as $$
 select case when exists(select from storage.buckets where id='pan' and not public)
   and (select count(*) from pan_private.keys)=2
   and to_regclass('pan_private.shares') is not null
   and to_regprocedure('public.pan_create_share(uuid[],integer,integer)') is not null
   and to_regprocedure('public.pan_create_upload_key(integer,integer)') is not null
   and to_regprocedure('public.pan_reserve_upload(text,uuid)') is not null
   and to_regprocedure('public.pan_register_upload(text,uuid,text,bigint,text)') is not null
   and to_regprocedure('public.pan_authorize_download(text)') is not null
   and to_regprocedure('public.pan_finish_download(text)') is not null
   then 'pan-ready' else 'pending' end
$$;
drop policy if exists pan_member on storage.objects;
create policy pan_member on storage.objects for all to authenticated
 using(bucket_id='pan' and public.pan_can_read(name))
 with check(bucket_id='pan' and ((public.pan_role()='admin' and name ~ '^[a-f0-9]{64}$') or (public.pan_upload_can_write(name) and name ~ '^[a-f0-9]{64}$')));
drop policy if exists pan_private_writes on storage.objects;
create policy pan_private_writes on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'pan' or (public.pan_role()='admin' and name ~ '^[a-f0-9]{64}$') or (public.pan_upload_can_write(name) and name ~ '^[a-f0-9]{64}$'));
revoke execute on function public.pan_create_upload_key(integer,integer),public.pan_reserve_upload(text,uuid),public.pan_register_upload(text,uuid,text,bigint,text),public.pan_upload_can_write(text),public.pan_cancel_upload(uuid),public.pan_authorize_download(text),public.pan_finish_download(text),public.pan_share_path_allowed(uuid,text) from public,anon;
grant execute on function public.pan_create_upload_key(integer,integer),public.pan_reserve_upload(text,uuid),public.pan_register_upload(text,uuid,text,bigint,text),public.pan_upload_can_write(text),public.pan_cancel_upload(uuid),public.pan_authorize_download(text),public.pan_finish_download(text) to authenticated;
grant execute on function public.pan_unlock(text),public.pan_role(),public.pan_visible(uuid),public.pan_can_read(text),public.pan_read(text) to authenticated;
grant execute on function public.app_health() to anon,authenticated;
notify pgrst,'reload schema';
commit;
