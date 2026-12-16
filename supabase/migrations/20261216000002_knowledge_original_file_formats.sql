-- Additive extension of original file storage. Apply after explicit release approval.
begin;
alter table public.knowledge_original_files
 add column if not exists original_filename text not null default 'original.pdf',
 add column if not exists mime_type text not null default 'application/pdf';
alter table public.knowledge_original_files drop constraint if exists knowledge_original_files_size_bytes_check;
alter table public.knowledge_original_files add constraint knowledge_original_files_size_bytes_check check(size_bytes between 1 and 10485760);
alter table public.knowledge_original_files drop constraint if exists knowledge_original_files_filename_check;
alter table public.knowledge_original_files add constraint knowledge_original_files_filename_check check(char_length(original_filename) between 1 and 180);
alter table public.knowledge_original_files drop constraint if exists knowledge_original_files_mime_check;
alter table public.knowledge_original_files add constraint knowledge_original_files_mime_check check(mime_type in('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain','text/markdown','text/html'));
update storage.buckets set allowed_mime_types=array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain','text/markdown','text/html'],public=false,file_size_limit=10485760 where id='knowledge-originals';
-- New originals cannot be duplicated even by simultaneous finalizations.
-- If an existing environment already contains duplicate originals, fail rather than delete data.
create unique index if not exists knowledge_original_files_unique_sha256 on public.knowledge_original_files(sha256);
alter table public.knowledge_docs drop constraint if exists knowledge_docs_source_type_check;
alter table public.knowledge_docs add constraint knowledge_docs_source_type_check check(source_type in('pdf','docx','txt','md','manual','html'));
alter table public.knowledge_docs add column if not exists category text;
alter table public.knowledge_docs drop constraint if exists knowledge_docs_category_check;
alter table public.knowledge_docs add constraint knowledge_docs_category_check check(category in('local','family','welfare','rights','health','environment','business','legal','governance','other'));
create table if not exists public.knowledge_document_provenance(
 doc_id uuid primary key references public.knowledge_docs(id) on delete restrict,
 official_identity text not null check(length(official_identity) between 1 and 180),
 official_version text not null check(length(official_version) between 1 and 180),
 jurisdiction text not null check(length(jurisdiction) between 1 and 180),
 source_url text not null check(length(source_url) between 1 and 1000),
 publication_date date not null,
 legal_status_review text not null check(length(legal_status_review) between 1 and 2000),
 reviewed_by text not null check(length(reviewed_by) between 1 and 180),
 reviewed_at date not null,
 reviewed_text_sha256 text not null check(reviewed_text_sha256 ~ '^[0-9a-f]{64}$'),
 original_sha256 text not null check(original_sha256 ~ '^[0-9a-f]{64}$'),
 unique(official_identity,official_version,jurisdiction)
);
alter table public.knowledge_document_provenance enable row level security;
revoke all on public.knowledge_document_provenance from public,anon,authenticated;
grant select,insert on public.knowledge_document_provenance to service_role;
-- Require extraction evidence for new originals without changing legacy rows.
alter table public.knowledge_docs add column if not exists original_required boolean not null default false;
create table if not exists public.knowledge_extraction_evidence(
 doc_id uuid primary key references public.knowledge_docs(id) on delete restrict,
 original_sha256 text not null check(original_sha256 ~ '^[0-9a-f]{64}$'),
 text_sha256 text not null check(text_sha256 ~ '^[0-9a-f]{64}$'),
 engine text not null check(engine in('pypdf','opendataloader','docx-xml','utf8','html-parser')),
 physical_pages integer check(physical_pages between 1 and 200),
 structured jsonb,
 page_coverage jsonb,
 warnings jsonb not null default '[]'::jsonb,
 created_at timestamptz not null default now()
);
alter table public.knowledge_extraction_evidence enable row level security;
revoke all on public.knowledge_extraction_evidence from public,anon,authenticated;
grant select,insert on public.knowledge_extraction_evidence to service_role;
create or replace function public.store_knowledge_original_draft(p_doc_id uuid,p_text text,p_chunks jsonb,p_pages jsonb,p_evidence jsonb)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare n integer; d public.knowledge_docs%rowtype; o public.knowledge_original_files%rowtype;
begin
 select * into d from public.knowledge_docs where id=p_doc_id for update;
 if not found or d.status<>'draft' then raise exception 'Only drafts may be extracted'; end if;
 select * into o from public.knowledge_original_files where doc_id=p_doc_id;
 if not found or o.sha256 is distinct from p_evidence->>'original_sha256' then raise exception 'Original checksum not verified'; end if;
 if encode(sha256(convert_to(p_text,'UTF8')),'hex') is distinct from p_evidence->>'text_sha256' then raise exception 'Extracted text checksum mismatch'; end if;
 if jsonb_typeof(p_pages) is distinct from 'array' or jsonb_array_length(p_pages)<>jsonb_array_length(p_chunks) then raise exception 'Chunk page metadata mismatch'; end if;
 n:=public.store_knowledge_draft(p_doc_id,p_text,p_chunks);
 insert into public.knowledge_extraction_evidence(doc_id,original_sha256,text_sha256,engine,physical_pages,structured,page_coverage,warnings)
 values(p_doc_id,o.sha256,p_evidence->>'text_sha256',p_evidence->>'engine',(p_evidence->>'physical_pages')::integer,p_evidence->'structured',p_evidence->'page_coverage',coalesce(p_evidence->'warnings','[]'::jsonb))
 on conflict(doc_id) do nothing;
 if not exists(select 1 from public.knowledge_extraction_evidence e where e.doc_id=p_doc_id and e.original_sha256=o.sha256 and e.text_sha256=p_evidence->>'text_sha256' and e.engine=p_evidence->>'engine') then raise exception 'Conflicting extraction evidence'; end if;
 update public.knowledge_chunks c set metadata=coalesce(c.metadata,'{}'::jsonb)||jsonb_strip_nulls(jsonb_build_object('source_url',d.source_reference,'page_number',(p_pages->c.chunk_index),'original_sha256',o.sha256))
 where c.doc_id::text=p_doc_id::text and c.publication_status='draft';
 return n;
end;
$$;
revoke all on function public.store_knowledge_original_draft(uuid,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.store_knowledge_original_draft(uuid,text,jsonb,jsonb,jsonb) to service_role;
create or replace function public.require_original_extraction_for_publication()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if new.status='active' and old.status is distinct from 'active' and (new.original_required or exists(select 1 from public.knowledge_original_files where doc_id=new.id)) then
  if not exists(select 1 from public.knowledge_original_files o join public.knowledge_extraction_evidence e on e.doc_id=o.doc_id
    where o.doc_id=new.id and e.original_sha256=o.sha256 and e.text_sha256=encode(sha256(convert_to(new.extracted_text,'UTF8')),'hex')) then
    raise exception 'Original extraction evidence is incomplete';
  end if;
 end if;
 return new;
end;
$$;
revoke all on function public.require_original_extraction_for_publication() from public,anon,authenticated;
grant execute on function public.require_original_extraction_for_publication() to service_role;
drop trigger if exists knowledge_original_publication_guard on public.knowledge_docs;
create trigger knowledge_original_publication_guard before update of status on public.knowledge_docs for each row execute function public.require_original_extraction_for_publication();
-- Durable extraction and indexing state; only the service role can enqueue/claim.
create table if not exists public.knowledge_processing_jobs(
 doc_id uuid primary key references public.knowledge_docs(id) on delete restrict,
 original_sha256 text not null check(original_sha256 ~ '^[0-9a-f]{64}$'),
 requested_by uuid not null,
 reviewed_by uuid,
 reviewed_source text,
 state text not null default 'queued' check(state in('queued','processing','indexing','review_required','active','failed')),
 failures integer not null default 0 check(failures between 0 and 8),
 available_at timestamptz not null default now(),
 lease_token uuid,
 lease_until timestamptz,
 error_code text,
 updated_at timestamptz not null default now(),
 check((reviewed_by is null)=(reviewed_source is null))
);
alter table public.knowledge_processing_jobs enable row level security;
revoke all on public.knowledge_processing_jobs from public,anon,authenticated;
grant select,insert,update on public.knowledge_processing_jobs to service_role;
create index if not exists knowledge_processing_jobs_ready_idx on public.knowledge_processing_jobs(state,available_at);
create or replace function public.enqueue_knowledge_original(p_doc_id uuid,p_actor uuid,p_sha256 text,p_reviewed boolean)
returns text language plpgsql security invoker set search_path=pg_catalog,public as $$
declare d public.knowledge_docs%rowtype; j public.knowledge_processing_jobs%rowtype; reviewer uuid; source text;
begin
 select * into d from public.knowledge_docs where id=p_doc_id for update;
 if not found or d.status<>'draft' or d.uploaded_by is distinct from p_actor then raise exception 'Original draft not permitted'; end if;
 if not exists(select 1 from public.knowledge_original_files where doc_id=p_doc_id and sha256=p_sha256) then raise exception 'Original checksum not verified'; end if;
 if p_reviewed and d.audience='public' and d.revision_of is null and d.source_reference ~* '^https://[a-z0-9.-]+\.gov\.ph/' then reviewer:=p_actor; source:=d.source_reference; end if;
 insert into public.knowledge_processing_jobs(doc_id,original_sha256,requested_by,reviewed_by,reviewed_source)
 values(p_doc_id,p_sha256,p_actor,reviewer,source) on conflict(doc_id) do nothing;
 select * into j from public.knowledge_processing_jobs where doc_id=p_doc_id;
 if j.original_sha256 is distinct from p_sha256 or j.requested_by is distinct from p_actor then raise exception 'Conflicting original job'; end if;
 return j.state;
end;
$$;
create or replace function public.claim_knowledge_original()
returns setof public.knowledge_processing_jobs language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 -- A stale lease is counted as a failed attempt before the next worker claims it.
 update public.knowledge_processing_jobs set failures=least(failures+1,8),
 state=case when failures>=7 then 'failed' else 'queued' end,
 error_code='STALE_LEASE',lease_token=null,lease_until=null,updated_at=now()
 where state='processing' and lease_until<now();
 return query
 with candidate as (
  select j.doc_id from public.knowledge_processing_jobs j
  where j.state in('queued','indexing') and j.available_at<=now() and j.failures<8
  order by j.available_at,j.doc_id for update skip locked limit 1
 )
 update public.knowledge_processing_jobs j set state='processing',lease_token=gen_random_uuid(),lease_until=now()+interval '15 minutes',updated_at=now()
 from candidate c where j.doc_id=c.doc_id returning j.*;
end;
$$;
revoke all on function public.enqueue_knowledge_original(uuid,uuid,text,boolean) from public,anon,authenticated;
revoke all on function public.claim_knowledge_original() from public,anon,authenticated;
grant execute on function public.enqueue_knowledge_original(uuid,uuid,text,boolean) to service_role;
grant execute on function public.claim_knowledge_original() to service_role;
commit;
