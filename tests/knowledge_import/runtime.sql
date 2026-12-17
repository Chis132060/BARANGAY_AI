-- Disposable Supabase CLI instance only. The CLI supplies auth, storage and roles.
alter table public.knowledge_docs add column uploaded_by uuid, add column source_type text default 'manual';
alter table public.knowledge_embeddings_local add column provider text, add column model text,
 add column model_version text, add column dimension integer;
alter table public.ingestion_jobs add column chunk_id uuid references public.knowledge_chunks(id),
 add column embedding_space_id text, add column provider text, add column retry_count integer default 0,
 add column started_at timestamptz, add column completed_at timestamptz, add column error_type text,
 add column created_at timestamptz default now(), add unique(chunk_id,embedding_space_id);
create table public.roles(id int primary key,name text);
create table public.users(id uuid primary key,role_id int references public.roles(id));
create table public.permissions(role_id int,module text,can_create boolean,can_approve boolean);
insert into public.roles values(1,'Secretary'),(2,'Resident');
insert into public.permissions values(1,'documents',true,true);
revoke all on public.roles,public.users,public.permissions from public,anon,authenticated;
grant all on public.roles,public.users,public.permissions,public.verified_legal_sources to service_role;
\ir ../../supabase/migrations/20261215145843_repair_knowledge_index_and_visibility.sql
\ir ../../supabase/migrations/20261216000001_knowledge_original_files.sql
\ir ../../supabase/migrations/20261216000002_knowledge_original_file_formats.sql
\ir ../../supabase/migrations/20261217000001_atomic_knowledge_upload.sql
notify pgrst,'reload schema';
