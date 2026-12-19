-- Run in a disposable local database only. Uses three synthetic sessions.
begin;
insert into auth.users(id) select ('00000000-1111-4000-8000-00000000000'||i)::uuid from generate_series(1,3) i;
insert into pan_private.sessions(user_id,role_name,expires) values ('00000000-1111-4000-8000-000000000001','admin',now()+interval '1 hour'),('00000000-1111-4000-8000-000000000002','guest',now()+interval '1 hour');
set local role authenticated;
set local request.jwt.claim.sub='00000000-1111-4000-8000-000000000001';
insert into public.pan_files(id,name,parent,folder,hash,updated,hidden) values ('01000000-1111-4000-8000-000000000001','hidden-test',null,true,null,0,true),('01000000-1111-4000-8000-000000000002','child','01000000-1111-4000-8000-000000000001',false,'test-secret',0,false),('01000000-1111-4000-8000-000000000003','public-test',null,false,'test-visible',0,false);
set local request.jwt.claim.sub='00000000-1111-4000-8000-000000000002';
do $$begin
 if exists(select from public.pan_files where hash='test-secret') or public.pan_read('test-secret') or not public.pan_read('test-visible') then raise exception 'guest visibility failed'; end if;
 delete from public.pan_files where hash='test-visible';if found then raise exception 'unexpected delete';end if;
 begin insert into public.pan_files(id,name,folder,updated) values(gen_random_uuid(),'denied',true,0);raise exception 'unexpected write';exception when insufficient_privilege then null;end;
end$$;
set local request.jwt.claim.sub='00000000-1111-4000-8000-000000000003';
do $$begin if exists(select from public.pan_files) or public.pan_read('test-visible') then raise exception 'access before unlock';end if;end$$;
rollback;
