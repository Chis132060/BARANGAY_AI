\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key,bucket_id text);
alter table storage.objects enable row level security;
create table public.knowledge_docs(id uuid primary key,source_type text check(source_type in ('pdf','txt','md','docx','manual')),status text not null,extracted_text text,source_reference text,uploaded_by uuid,audience text,revision_of uuid);
create table public.knowledge_chunks(id uuid primary key default gen_random_uuid(),doc_id uuid,chunk_index int,content text,metadata jsonb,publication_status text);
-- A minimal equivalent fixture for the pre-existing atomic draft RPC.
create function public.store_knowledge_draft(p_doc_id uuid,p_text text,p_chunks jsonb) returns integer language plpgsql as $$
begin
 update public.knowledge_docs set extracted_text=p_text where id=p_doc_id and status='draft';
 if not found then raise exception 'not draft'; end if;
 if not exists(select 1 from public.knowledge_chunks where doc_id=p_doc_id) then
 insert into public.knowledge_chunks(doc_id,chunk_index,content,metadata,publication_status)
 select p_doc_id,ordinality::int-1,value,'{}','draft' from jsonb_array_elements_text(p_chunks) with ordinality;
 end if;
 return jsonb_array_length(p_chunks);
end;$$;
\ir ../../supabase/migrations/20261216000001_knowledge_original_files.sql
\ir ../../supabase/migrations/20261216000002_knowledge_original_file_formats.sql
-- Reapplying must be safe on the isolated fixture.
\ir ../../supabase/migrations/20261216000001_knowledge_original_files.sql
\ir ../../supabase/migrations/20261216000002_knowledge_original_file_formats.sql
do $$
declare id1 uuid:=gen_random_uuid(); id2 uuid:=gen_random_uuid(); id3 uuid:=gen_random_uuid(); h text:=repeat('a',64); t text:='Sample extracted original'; th text:=encode(sha256(convert_to(t,'UTF8')),'hex'); n integer;
begin
 if (select public from storage.buckets where id='knowledge-originals') then raise exception 'bucket must be private'; end if;
 if has_table_privilege('authenticated','public.knowledge_extraction_evidence','SELECT') then raise exception 'metadata privilege leaked'; end if;
 if has_function_privilege('anon','public.store_knowledge_original_draft(uuid,text,jsonb,jsonb,jsonb)','EXECUTE') then raise exception 'rpc privilege leaked'; end if;
 insert into public.knowledge_docs(id,source_type,status,original_required) values(id1,'pdf','draft',true),(id2,'pdf','draft',true),(id3,'manual','draft',false);
 begin
  update public.knowledge_docs set status='active' where id=id1;
  raise exception 'guard bypassed';
 exception when raise_exception then
  if sqlerrm<>'Original extraction evidence is incomplete' then raise; end if;
 end;
 insert into public.knowledge_original_files(doc_id,sha256,size_bytes) values(id1,h,50);
 begin
  insert into public.knowledge_original_files(doc_id,sha256,size_bytes) values(id2,h,50);
  raise exception 'duplicate accepted';
 exception when unique_violation then null;
 end;
 begin
  perform public.store_knowledge_original_draft(id1,t,jsonb_build_array(t),'[1]'::jsonb,jsonb_build_object('original_sha256',h,'text_sha256',repeat('b',64),'engine','pypdf','physical_pages',1));
  raise exception 'invalid text checksum accepted';
 exception when raise_exception then
  if sqlerrm<>'Extracted text checksum mismatch' then raise; end if;
 end;
 n:=public.store_knowledge_original_draft(id1,t,jsonb_build_array(t),'[1]'::jsonb,jsonb_build_object('original_sha256',h,'text_sha256',th,'engine','pypdf','physical_pages',1,'page_coverage','[1]'::jsonb));
 if n<>1 or not exists(select 1 from public.knowledge_chunks where doc_id=id1 and metadata->>'page_number'='1') then raise exception 'page metadata missing'; end if;
 update public.knowledge_docs set status='active' where id=id1;
 update public.knowledge_docs set status='active' where id=id3;
end;$$;
select 'PASS: original migrations, idempotence, checksum, duplicate and publication guard' as evidence;

do $$
declare d uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); h text:=repeat('c',64); j public.knowledge_processing_jobs%rowtype;
begin
 insert into public.knowledge_docs(id,source_type,status,original_required,uploaded_by,audience,source_reference) values(d,'pdf','draft',true,a,'public','https://example.gov.ph/sample.pdf');
 insert into public.knowledge_original_files(doc_id,sha256,size_bytes) values(d,h,50);
 if public.enqueue_knowledge_original(d,a,h,true)<>'queued' then raise exception 'queue failed'; end if;
 perform public.enqueue_knowledge_original(d,a,h,true);
 select * into j from public.claim_knowledge_original();
 if j.doc_id is distinct from d or j.reviewed_by is distinct from a or j.lease_token is null then raise exception 'claim failed'; end if;
 if exists(select 1 from public.claim_knowledge_original()) then raise exception 'duplicate claim'; end if;
 update public.knowledge_processing_jobs set lease_until=now()-interval '1 minute' where doc_id=d;
 select * into j from public.claim_knowledge_original();
 if j.doc_id is distinct from d or j.failures<>1 then raise exception 'stale recovery failed'; end if;
 if has_function_privilege('authenticated','public.claim_knowledge_original()','EXECUTE') then raise exception 'worker privilege leaked'; end if;
end;$$;
select 'PASS: durable enqueue, exclusive lease, stale recovery' as evidence;
