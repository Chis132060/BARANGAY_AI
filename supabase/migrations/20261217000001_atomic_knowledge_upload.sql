-- Atomic finalization and publication. Service-side authorization remains mandatory.
begin;
create or replace function public.finalize_knowledge_upload(
 p_doc_id uuid,p_actor uuid,p_sha256 text,p_size bigint,p_filename text,p_mime text,p_reviewed boolean
) returns text language plpgsql security invoker set search_path=pg_catalog,public as $$
declare d public.knowledge_docs%rowtype;
begin
 select * into d from public.knowledge_docs where id=p_doc_id for update;
 if not found or d.status<>'draft' or not d.original_required or d.uploaded_by is distinct from p_actor then
   raise exception 'Original draft not permitted';
 end if;
 insert into public.knowledge_original_files(doc_id,sha256,size_bytes,original_filename,mime_type)
 values(p_doc_id,p_sha256,p_size,p_filename,p_mime) on conflict(doc_id) do nothing;
 if not exists(select 1 from public.knowledge_original_files where doc_id=p_doc_id and sha256=p_sha256
   and size_bytes=p_size and original_filename=p_filename and mime_type=p_mime) then
   raise exception 'Original file integrity mismatch';
 end if;
 return public.enqueue_knowledge_original(p_doc_id,p_actor,p_sha256,p_reviewed);
end;
$$;

create or replace function public.set_knowledge_publication(p_doc_id uuid,p_status text,p_lease uuid)
returns void language plpgsql security invoker set search_path=pg_catalog,public as $$
declare d public.knowledge_docs%rowtype; j public.knowledge_processing_jobs%rowtype;
begin
 select * into d from public.knowledge_docs where id=p_doc_id for update;
 select * into j from public.knowledge_processing_jobs where doc_id=p_doc_id for update;
 if not found or p_status is distinct from 'active' or j.state<>'processing' or j.lease_token is distinct from p_lease or p_lease is null
    or j.lease_until is null or j.lease_until<=clock_timestamp() or j.reviewed_by is null
    or j.reviewed_by is distinct from j.requested_by or j.requested_by is distinct from d.uploaded_by
    or d.source_reference is distinct from j.reviewed_source or d.status<>'draft'
    or d.audience is distinct from 'public' or d.revision_of is not null or not d.original_required then
   raise exception 'Review or lease no longer valid';
 end if;
 if not exists(
    select 1 from public.knowledge_extraction_evidence e
    where e.doc_id=p_doc_id and e.original_sha256=j.original_sha256 and
    (e.warnings='[]'::jsonb or exists(select 1 from public.knowledge_document_provenance p
      where p.doc_id=e.doc_id and p.reviewed_text_sha256=e.text_sha256
      and p.original_sha256=e.original_sha256 and p.source_url=j.reviewed_source))
 ) then raise exception 'Extraction review missing'; end if;
 if not exists(select 1 from public.knowledge_index_status(array[p_doc_id])
    where total_chunks>0 and total_chunks=indexed_chunks and pending_jobs=0 and failed_jobs=0) then
    raise exception 'Indexing is incomplete';
 end if;
 perform public.set_knowledge_publication(p_doc_id,'active');
 update public.knowledge_processing_jobs set state='active',lease_token=null,lease_until=null,
    error_code=null,failures=0,updated_at=now() where doc_id=p_doc_id;
end;
$$;
revoke all on function public.finalize_knowledge_upload(uuid,uuid,text,bigint,text,text,boolean), public.set_knowledge_publication(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.finalize_knowledge_upload(uuid,uuid,text,bigint,text,text,boolean), public.set_knowledge_publication(uuid,text,uuid) to service_role;
commit;
