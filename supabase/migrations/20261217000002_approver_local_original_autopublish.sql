-- Allow authorized approvers (Super Admin / Barangay Captain, verified server-side
-- by require_document_manager(actor, 'approve') in both queue_original and original_job_worker)
-- to auto-activate reviewed public original uploads with any non-empty official source reference
-- (including local Barangay Tandang Sora ordinances/resolutions/memos, not only .gov.ph URLs).
-- Unreviewed uploads, staff uploads without canApprove, warnings/OCR issues, and incomplete
-- indexes remain protected in draft/review_required state.
begin;

create or replace function public.enqueue_knowledge_original(
 p_doc_id uuid,
 p_actor uuid,
 p_sha256 text,
 p_reviewed boolean
)
returns text
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
 d public.knowledge_docs%rowtype;
 j public.knowledge_processing_jobs%rowtype;
 reviewer uuid;
 source text;
begin
 select * into d from public.knowledge_docs where id = p_doc_id for update;
 if not found or d.status <> 'draft' or d.uploaded_by is distinct from p_actor then
  raise exception 'Original draft not permitted';
 end if;
 if not exists(
  select 1 from public.knowledge_original_files where doc_id = p_doc_id and sha256 = p_sha256
 ) then
  raise exception 'Original checksum not verified';
 end if;
 if p_reviewed
    and d.audience = 'public'
    and d.revision_of is null
    and nullif(btrim(coalesce(d.source_reference, '')), '') is not null
 then
  reviewer := p_actor;
  source := d.source_reference;
 end if;
 insert into public.knowledge_processing_jobs(doc_id, original_sha256, requested_by, reviewed_by, reviewed_source)
 values(p_doc_id, p_sha256, p_actor, reviewer, source)
 on conflict(doc_id) do nothing;
 select * into j from public.knowledge_processing_jobs where doc_id = p_doc_id;
 if j.original_sha256 is distinct from p_sha256 or j.requested_by is distinct from p_actor then
  raise exception 'Conflicting original job';
 end if;
 return j.state;
end;
$$;

revoke all on function public.enqueue_knowledge_original(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.enqueue_knowledge_original(uuid, uuid, text, boolean) to service_role;

commit;
