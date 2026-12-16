-- Additive, reviewed migration. Apply only after authorized release and backup.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('knowledge-originals','knowledge-originals',false,10485760,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf'];
drop policy if exists "knowledge originals deny direct client access" on storage.objects;
create policy "knowledge originals deny direct client access"
on storage.objects as restrictive for all to anon,authenticated
using(bucket_id <> 'knowledge-originals') with check(bucket_id <> 'knowledge-originals');
create table if not exists public.knowledge_original_files(
 doc_id uuid primary key references public.knowledge_docs(id) on delete restrict,
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 size_bytes integer not null check(size_bytes between 16 and 10485760),
 created_at timestamptz not null default now()
);
alter table public.knowledge_original_files enable row level security;
revoke all on public.knowledge_original_files from public,anon,authenticated;
grant select,insert on public.knowledge_original_files to service_role;
commit;
