-- Apply only to an isolated staging database first.
-- No public bucket, direct authenticated object access, or resident records changed.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('knowledge-originals','knowledge-originals',false,10485760,array['application/pdf'])
on conflict (id) do nothing;
-- Restrictive policy prevents broad pre-existing storage policies from granting
-- direct access. Server service role and object-specific signed upload tokens
-- remain the intended access paths.
create policy "knowledge originals deny direct client access"
on storage.objects as restrictive for all to anon, authenticated
using (bucket_id <> 'knowledge-originals')
with check (bucket_id <> 'knowledge-originals');
