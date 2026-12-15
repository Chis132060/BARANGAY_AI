-- ONLY an empty disposable PostgreSQL database, never production. Synthetic vectors are not AI-generated embeddings.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE EXTENSION vector;
CREATE TYPE knowledge_source_type AS ENUM('LOCAL','WEB');
CREATE TYPE knowledge_trust_level AS ENUM('GENERAL','VERIFIED','TRUSTED','AUTHORITATIVE','UNVERIFIED');
CREATE TABLE knowledge_docs(id uuid PRIMARY KEY,title text NOT NULL,status text DEFAULT 'draft',audience text DEFAULT 'public',file_url text);
CREATE TABLE verified_legal_sources(id uuid PRIMARY KEY,title text,source_url text,status text,verified_at timestamptz,summary text);
CREATE TABLE knowledge_chunks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),doc_id uuid REFERENCES knowledge_docs(id),chunk_index int NOT NULL,content text NOT NULL,metadata jsonb DEFAULT '{}',source_type knowledge_source_type DEFAULT 'LOCAL',source_domain text,trust_level knowledge_trust_level DEFAULT 'GENERAL',published_at timestamptz,content_hash text,fts_vector tsvector,embedding vector(3072));
CREATE TABLE knowledge_embeddings_gemini(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),chunk_id uuid UNIQUE REFERENCES knowledge_chunks(id),content_hash text,embedding_space_id text,embedding vector(3072));
CREATE TABLE knowledge_embeddings_local(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),chunk_id uuid UNIQUE REFERENCES knowledge_chunks(id),content_hash text,embedding_space_id text,embedding vector(384));
CREATE TABLE ingestion_jobs(job_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),document_id uuid REFERENCES knowledge_docs(id),status text);
INSERT INTO knowledge_docs VALUES ('f2000000-0000-4000-8000-000000000001','RA 76543 - Synthetic Reference','active','public',null),('f2000000-0000-4000-8000-000000000002','Private QA reference','active','staff',null),('f2000000-0000-4000-8000-000000000003','Unreviewed QA reference','active','public',null);
INSERT INTO verified_legal_sources VALUES ('f3000000-0000-4000-8000-000000000001','RA 76543 - Synthetic Reference','https://example.invalid','Published',now(),'Synthetic reference for testing retrieval.');
INSERT INTO knowledge_chunks(doc_id,chunk_index,content,trust_level) VALUES ('f2000000-0000-4000-8000-000000000001',0,'Synthetic reference for testing retrieval.','VERIFIED'),('f2000000-0000-4000-8000-000000000002',0,'Synthetic reference for testing retrieval.','VERIFIED'),('f2000000-0000-4000-8000-000000000003',0,'Synthetic reference for testing retrieval.','VERIFIED');
