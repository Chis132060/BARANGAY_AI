-- ROLLBACK for pending migrations 20261216000001, 20261216000002, 20261217000001.
-- Only removes objects those migrations created. Run ONLY if the migrations must be reverted
-- and ONLY after confirming no new original uploads need to be kept (new tables are dropped).
begin;
drop function if exists public.finalize_knowledge_upload(uuid,uuid,text,bigint,text,text,boolean);
drop function if exists public.set_knowledge_publication(uuid,text,uuid);
drop function if exists public.claim_knowledge_original();
drop function if exists public.enqueue_knowledge_original(uuid,uuid,text,boolean);
drop trigger if exists knowledge_original_publication_guard on public.knowledge_docs;
drop function if exists public.require_original_extraction_for_publication();
drop function if exists public.store_knowledge_original_draft(uuid,text,jsonb,jsonb,jsonb);
drop table if exists public.knowledge_processing_jobs;
drop table if exists public.knowledge_extraction_evidence;
drop table if exists public.knowledge_document_provenance;
drop table if exists public.knowledge_original_files;
alter table public.knowledge_docs drop constraint if exists knowledge_docs_category_check;
alter table public.knowledge_docs drop column if exists category;
alter table public.knowledge_docs drop column if exists original_required;
-- No earlier migration defines knowledge_docs_source_type_check, so dropping it restores prior state.
alter table public.knowledge_docs drop constraint if exists knowledge_docs_source_type_check;
drop policy if exists "knowledge originals deny direct client access" on storage.objects;
-- The 'knowledge-originals' bucket must be emptied via the Storage API before deleting it.
commit;
