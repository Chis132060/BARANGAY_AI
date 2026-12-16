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
commit;
