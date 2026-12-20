-- Run in a disposable local database only. Uses three synthetic sessions.
begin;
do $$begin if public.app_health()<>'pan-ready' then raise exception 'current schema health check failed';end if;end$$;
-- Deliberately add permissive legacy policies; restrictive scopes must still contain shares.
create policy pan_test_broad_files on public.pan_files for all to authenticated using(true) with check(true);
create policy pan_test_broad_storage on storage.objects for select to authenticated using(bucket_id='pan');
insert into auth.users(id) select ('00000000-1111-4000-8000-00000000000'||i)::uuid from generate_series(1,3) i;
insert into pan_private.sessions(user_id,role_name,expires) values ('00000000-1111-4000-8000-000000000001','admin',now()+interval '1 hour'),('00000000-1111-4000-8000-000000000002','guest',now()+interval '1 hour');
set local role authenticated;
set local request.jwt.claim.sub='00000000-1111-4000-8000-000000000001';
insert into public.pan_files(id,name,parent,folder,hash,updated,hidden) values ('01000000-1111-4000-8000-000000000001','hidden-test',null,true,null,0,true),('01000000-1111-4000-8000-000000000002','child','01000000-1111-4000-8000-000000000001',false,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',0,false),('01000000-1111-4000-8000-000000000003','public-test',null,false,'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',0,false);
insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'pan','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),(gen_random_uuid(),'pan','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
set local request.jwt.claim.sub='00000000-1111-4000-8000-000000000002';
do $$begin
 if exists(select from public.pan_files where hash='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') or public.pan_read('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') or not public.pan_read('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') then raise exception 'guest visibility failed'; end if;
 delete from public.pan_files where hash='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';if found then raise exception 'unexpected delete';end if;
 begin insert into public.pan_files(id,name,folder,updated) values(gen_random_uuid(),'denied',true,0);raise exception 'unexpected write';exception when insufficient_privilege then null;end;
end$$;
set local request.jwt.claim.sub='00000000-1111-4000-8000-000000000003';
do $$begin if exists(select from public.pan_files) or public.pan_read('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') then raise exception 'access before unlock';end if;end$$;
set local request.jwt.claim.sub='00000000-1111-4000-8000-000000000001';
do $$declare k text;begin
 select access_key into k from public.pan_create_share(array['01000000-1111-4000-8000-000000000003'::uuid],1,1);
 if public.pan_unlock(k)<>'share' then raise exception 'share key unlock failed';end if;
 if (select count(*) from public.pan_files)<>1 or not exists(select from public.pan_files where hash='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') or exists(select from public.pan_files where hash='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') then raise exception 'share scope leaked metadata';end if;
 delete from public.pan_files where hash='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';if found then raise exception 'share deleted a file';end if;
 update public.pan_files set name='compromised' where hash='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';if found then raise exception 'share updated a file';end if;
 if not exists(select from storage.objects where bucket_id='pan' and name='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') then raise exception 'share download was rejected';end if;
 if exists(select from storage.objects where bucket_id='pan' and name='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') then raise exception 'share leaked storage object';end if;
 if public.pan_unlock(k) is not null then raise exception 'exhausted key unlocked again';end if;
end$$;
rollback;
