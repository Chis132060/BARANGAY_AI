-- Additive extension of original file storage. Apply after explicit release approval.
begin;
alter table public.knowledge_original_files
 add column if not exists original_filename text not null default 'original.pdf',
 add column if not exists mime_type text not null default 'application/pdf';
alter table public.knowledge_original_files drop constraint if exists knowledge_original_files_size_bytes_check;
alter table public.knowledge_original_files add constraint knowledge_original_files_size_bytes_check check(size_bytes between 1 and 10485760);
alter table public.knowledge_original_files add constraint knowledge_original_files_filename_check check(char_length(original_filename) between 1 and 180);
alter table public.knowledge_original_files add constraint knowledge_original_files_mime_check check(mime_type in('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain','text/markdown'));
update storage.buckets set allowed_mime_types=array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain','text/markdown'],public=false,file_size_limit=10485760 where id='knowledge-originals';
commit;
