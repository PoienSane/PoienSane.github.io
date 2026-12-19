-- Optional, run after setup. Add metadata only, never copy or modify Storage objects.
-- Legacy directory names remain in the object key. Import into one hidden folder for review.
begin;
insert into public.pan_files(id,name,folder,hidden,updated) values('b1182d87-8911-465b-bace-65209f3eae72','原存储桶文件',true,true,(extract(epoch from now())*1000)::bigint) on conflict(id) do nothing;
insert into public.pan_files(id,parent,name,folder,hash,size,mime,hidden,updated)
 select gen_random_uuid(),'b1182d87-8911-465b-bace-65209f3eae72',left(o.id::text,8)||'_'||right(regexp_replace(o.name,'^.*/',''),190),false,o.name,coalesce((o.metadata->>'size')::bigint,0),coalesce(o.metadata->>'mimetype',''),false,(extract(epoch from o.created_at)*1000)::bigint
 from storage.objects o where o.bucket_id='pan' and o.name !~ '^[a-f0-9]{64}$' and o.name not like '%/.emptyFolderPlaceholder' and not exists (select from public.pan_files f where f.hash=o.name) on conflict do nothing;
commit;
