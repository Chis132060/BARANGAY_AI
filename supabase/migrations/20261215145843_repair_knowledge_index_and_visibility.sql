-- Forward migration for deployed installations missing the November RAG access migration.
BEGIN;
-- Ate Sora knowledge access hardening.
-- Existing rows are intentionally classified as staff/draft by the column defaults.
-- A document must be explicitly reviewed and published before resident-facing RAG can return it.
-- barangay_id NULL means shared within this single-barangay deployment. Tenant-specific
-- documents remain excluded until a trusted tenant ID is configured by the backend.

ALTER TABLE public.knowledge_chunks
    ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'staff',
    ADD COLUMN IF NOT EXISTS publication_status text NOT NULL DEFAULT 'draft',
    ADD COLUMN IF NOT EXISTS effective_from timestamptz,
    ADD COLUMN IF NOT EXISTS expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS barangay_id uuid;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'knowledge_chunks_audience_check'
          AND conrelid = 'public.knowledge_chunks'::regclass
    ) THEN
        ALTER TABLE public.knowledge_chunks
            ADD CONSTRAINT knowledge_chunks_audience_check
            CHECK (audience IN ('public', 'staff'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'knowledge_chunks_publication_status_check'
          AND conrelid = 'public.knowledge_chunks'::regclass
    ) THEN
        ALTER TABLE public.knowledge_chunks
            ADD CONSTRAINT knowledge_chunks_publication_status_check
            CHECK (publication_status IN ('draft', 'approved', 'archived'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'knowledge_chunks_effective_window_check'
          AND conrelid = 'public.knowledge_chunks'::regclass
    ) THEN
        ALTER TABLE public.knowledge_chunks
            ADD CONSTRAINT knowledge_chunks_effective_window_check
            CHECK (effective_from IS NULL OR expires_at IS NULL OR expires_at > effective_from);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS knowledge_chunks_resident_visibility_idx
    ON public.knowledge_chunks (audience, publication_status, barangay_id, effective_from, expires_at);

-- Remove direct Data API access. The API uses the server-only service role and
-- the retrieval RPCs below enforce resident visibility before returning text.
DROP POLICY IF EXISTS "Allow public read access to knowledge_chunks" ON public.knowledge_chunks;
DROP POLICY IF EXISTS "Allow service role full access" ON public.knowledge_chunks;
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.knowledge_chunks FROM PUBLIC, anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.knowledge_chunks TO service_role;
DROP POLICY IF EXISTS "Service role manages knowledge chunks" ON public.knowledge_chunks;
CREATE POLICY "Service role manages knowledge chunks"
    ON public.knowledge_chunks FOR ALL TO service_role
    USING (true) WITH CHECK (true);

-- Embeddings and ingestion metadata are backend-only, not resident Data API tables.
DO $$
DECLARE
    table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'knowledge_embeddings_gemini',
        'knowledge_embeddings_local',
        'ingestion_jobs',
        'knowledge_entities',
        'knowledge_relationships',
        'knowledge_docs'
    ]
    LOOP
        IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
            EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
            EXECUTE format('GRANT ALL PRIVILEGES ON TABLE public.%I TO service_role', table_name);
        END IF;
    END LOOP;
END $$;





-- Live schema reconciliation: preserve approved versions; only backfill
-- verified legacy text when it exactly matches a published official summary.
ALTER TABLE public.knowledge_docs
 ADD COLUMN IF NOT EXISTS description text,
 ADD COLUMN IF NOT EXISTS source_reference text,
 ADD COLUMN IF NOT EXISTS extracted_text text,
 ADD COLUMN IF NOT EXISTS revision_of uuid REFERENCES public.knowledge_docs(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS knowledge_chunks_doc_position_unique ON public.knowledge_chunks(doc_id,chunk_index);
CREATE INDEX IF NOT EXISTS knowledge_chunks_fts_idx ON public.knowledge_chunks USING gin(fts_vector);
CREATE OR REPLACE FUNCTION public.refresh_knowledge_chunk_index()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE parent_title text;
BEGIN
 SELECT title INTO parent_title FROM public.knowledge_docs WHERE id::text=NEW.doc_id::text;
 NEW.fts_vector:=setweight(to_tsvector('english',coalesce(parent_title,'')),'A') ||
   setweight(to_tsvector('english',coalesce(NEW.content,'')),'B');
 NEW.content_hash:=encode(sha256(convert_to(NEW.content,'UTF8')),'hex');
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS refresh_knowledge_chunk_index ON public.knowledge_chunks;
CREATE TRIGGER refresh_knowledge_chunk_index BEFORE INSERT OR UPDATE OF content,doc_id
 ON public.knowledge_chunks FOR EACH ROW EXECUTE FUNCTION public.refresh_knowledge_chunk_index();
REVOKE ALL ON FUNCTION public.refresh_knowledge_chunk_index() FROM PUBLIC,anon,authenticated;
UPDATE public.knowledge_chunks SET content=content;
UPDATE public.knowledge_chunks c SET audience='public',publication_status='approved',
 metadata=coalesce(c.metadata,'{}'::jsonb)||jsonb_build_object('verified_legal_source_id',v.id,'title',v.title,'source_url',v.source_url)
FROM public.knowledge_docs d JOIN public.verified_legal_sources v
 ON v.title=d.title AND v.status='Published' AND v.verified_at IS NOT NULL
WHERE c.doc_id::text=d.id::text AND d.status='active' AND d.audience='public'
 AND c.publication_status='draft' AND c.barangay_id IS NULL
 AND regexp_replace(trim(c.content), '\s+', ' ', 'g')=regexp_replace(trim(v.summary), '\s+', ' ', 'g');

-- Atomic ingestion: identical retries return existing chunks; edits use new documents.
CREATE OR REPLACE FUNCTION public.store_knowledge_draft(p_doc_id uuid,p_text text,p_chunks jsonb)
RETURNS int LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE doc public.knowledge_docs%ROWTYPE; n int;
BEGIN
 SELECT * INTO doc FROM public.knowledge_docs WHERE id=p_doc_id FOR UPDATE;
 IF NOT FOUND OR doc.status<>'draft' THEN RAISE EXCEPTION 'Only an existing draft may be indexed'; END IF;
 IF p_text IS NULL OR length(trim(p_text)) NOT BETWEEN 1 AND 150000 OR jsonb_typeof(p_chunks) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid document text'; END IF;
 n:=jsonb_array_length(p_chunks);
 IF n NOT BETWEEN 1 AND 200 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_chunks) x WHERE jsonb_typeof(x)<>'string' OR length(trim(x#>>'{}')) NOT BETWEEN 1 AND 1800) THEN RAISE EXCEPTION 'Invalid chunks'; END IF;
 IF doc.extracted_text IS NOT NULL THEN
   IF doc.extracted_text=p_text AND (SELECT count(*) FROM public.knowledge_chunks WHERE doc_id::text=p_doc_id::text)=n THEN RETURN n; END IF;
   RAISE EXCEPTION 'Create a new revision to edit indexed text';
 END IF;
 IF EXISTS(SELECT 1 FROM public.knowledge_chunks WHERE doc_id::text=p_doc_id::text) THEN RAISE EXCEPTION 'Legacy draft already contains chunks; create a new revision'; END IF;
 UPDATE public.knowledge_docs SET extracted_text=p_text WHERE id=p_doc_id;
 INSERT INTO public.knowledge_chunks(doc_id,chunk_index,content,metadata,source_type,trust_level,audience,publication_status)
 SELECT p_doc_id,ordinality::int-1,value,jsonb_build_object('title',doc.title),'LOCAL','GENERAL','staff','draft'
 FROM jsonb_array_elements_text(p_chunks) WITH ORDINALITY AS x(value,ordinality);
 RETURN n;
END;
$$;
CREATE OR REPLACE FUNCTION public.set_knowledge_publication(p_doc_id uuid,p_status text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,extensions AS $$
DECLARE doc public.knowledge_docs%ROWTYPE;
BEGIN
 SELECT * INTO doc FROM public.knowledge_docs WHERE id=p_doc_id FOR UPDATE;
 IF NOT FOUND OR p_status IS NULL OR p_status NOT IN ('active','archived') THEN RAISE EXCEPTION 'Invalid document or status'; END IF;
 IF p_status='archived' THEN
   UPDATE public.knowledge_chunks SET publication_status='archived' WHERE doc_id::text=p_doc_id::text;
   UPDATE public.knowledge_docs SET status='archived' WHERE id=p_doc_id;
   RETURN;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.knowledge_chunks WHERE doc_id::text=p_doc_id::text) OR EXISTS(
   SELECT 1 FROM public.knowledge_chunks c WHERE c.doc_id::text=p_doc_id::text AND
   (c.fts_vector IS NULL OR NOT (
     EXISTS(SELECT 1 FROM public.knowledge_embeddings_gemini e WHERE e.chunk_id=c.id AND e.content_hash=c.content_hash AND e.embedding_space_id='gemini-embedding-2-v1' AND vector_dims(e.embedding)=3072)
     OR EXISTS(SELECT 1 FROM public.knowledge_embeddings_local e WHERE e.chunk_id=c.id AND e.content_hash=c.content_hash AND e.embedding_space_id='all-minilm-l6-v2-v1' AND vector_dims(e.embedding)=384)
   ))) THEN RAISE EXCEPTION 'Indexing is incomplete; retry before activation'; END IF;
 IF EXISTS(SELECT 1 FROM public.knowledge_docs newer WHERE newer.revision_of=p_doc_id AND newer.status='active') THEN RAISE EXCEPTION 'An active replacement exists'; END IF;
 IF doc.revision_of IS NOT NULL AND doc.status<>'active' THEN
   PERFORM id FROM public.knowledge_docs WHERE id=doc.revision_of FOR UPDATE;
   IF EXISTS(SELECT 1 FROM public.knowledge_docs other WHERE other.revision_of=doc.revision_of AND other.id<>p_doc_id AND other.status='active') THEN RAISE EXCEPTION 'A different revision is already active'; END IF;
   UPDATE public.knowledge_chunks SET publication_status='archived' WHERE doc_id::text=doc.revision_of::text;
   UPDATE public.knowledge_docs SET status='archived' WHERE id=doc.revision_of;
 END IF;
 UPDATE public.knowledge_chunks SET publication_status='approved',audience=CASE WHEN doc.audience='public' THEN 'public' ELSE 'staff' END
 WHERE doc_id::text=p_doc_id::text;
 UPDATE public.knowledge_docs SET status='active' WHERE id=p_doc_id;
END;
$$;
REVOKE ALL ON FUNCTION public.store_knowledge_draft(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.set_knowledge_publication(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.store_knowledge_draft(uuid,text,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_knowledge_publication(uuid,text) TO service_role;
-- Resident-facing vector retrieval: only explicitly public, approved, currently
-- effective, non-expired, deployment-wide content is eligible. Tenant-specific
-- rows are fail-closed until the API supplies a verified barangay scope.
CREATE OR REPLACE FUNCTION public.match_knowledge_embeddings_gemini (
    query_embedding vector(3072),
    match_threshold float,
    match_count int,
    filter_trust_level text[] DEFAULT '{}'
)
RETURNS TABLE (
    chunk_id uuid,
    document_id uuid,
    content text,
    trust_level text,
    source_type text,
    source_url text,
    similarity float
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, extensions
AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.id AS chunk_id,
        d.id AS document_id,
        c.content,
        c.trust_level::text,
        c.source_type::text,
        c.metadata->>'source_url' AS source_url,
        1 - (e.embedding <=> query_embedding) AS similarity
    FROM public.knowledge_embeddings_gemini e
    JOIN public.knowledge_chunks c ON e.chunk_id = c.id
    JOIN public.knowledge_docs d ON d.id::text = c.doc_id::text
    WHERE
        e.content_hash = c.content_hash
        AND e.embedding_space_id = 'gemini-embedding-2-v1'
        AND 1 - (e.embedding <=> query_embedding) > match_threshold
        AND (array_length(filter_trust_level, 1) IS NULL OR c.trust_level::text = ANY(filter_trust_level))
        AND d.status = 'active'
        AND d.audience = 'public'
        AND c.audience = 'public'
        AND c.publication_status = 'approved'
        AND (c.effective_from IS NULL OR c.effective_from <= now())
        AND (c.expires_at IS NULL OR c.expires_at > now())
        AND c.barangay_id IS NULL
      AND (NOT (coalesce(c.metadata,'{}'::jsonb) ? 'verified_legal_source_id')
        OR EXISTS (SELECT 1 FROM public.verified_legal_sources v
          WHERE v.id::text = c.metadata->>'verified_legal_source_id'
            AND v.status='Published' AND v.verified_at IS NOT NULL
            AND regexp_replace(trim(c.content), '\s+', ' ', 'g') = regexp_replace(trim(v.summary), '\s+', ' ', 'g')))
    ORDER BY e.embedding <=> query_embedding
    LIMIT LEAST(GREATEST(match_count, 1), 100);
END;
$$;

CREATE OR REPLACE FUNCTION public.match_knowledge_embeddings_local (
    query_embedding vector(384),
    match_threshold float,
    match_count int,
    filter_trust_level text[] DEFAULT '{}'
)
RETURNS TABLE (
    chunk_id uuid,
    document_id uuid,
    content text,
    trust_level text,
    source_type text,
    source_url text,
    similarity float
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, extensions
AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.id AS chunk_id,
        d.id AS document_id,
        c.content,
        c.trust_level::text,
        c.source_type::text,
        c.metadata->>'source_url' AS source_url,
        1 - (e.embedding <=> query_embedding) AS similarity
    FROM public.knowledge_embeddings_local e
    JOIN public.knowledge_chunks c ON e.chunk_id = c.id
    JOIN public.knowledge_docs d ON d.id::text = c.doc_id::text
    WHERE
        e.content_hash = c.content_hash
        AND e.embedding_space_id = 'all-minilm-l6-v2-v1'
        AND 1 - (e.embedding <=> query_embedding) > match_threshold
        AND (array_length(filter_trust_level, 1) IS NULL OR c.trust_level::text = ANY(filter_trust_level))
        AND d.status = 'active'
        AND d.audience = 'public'
        AND c.audience = 'public'
        AND c.publication_status = 'approved'
        AND (c.effective_from IS NULL OR c.effective_from <= now())
        AND (c.expires_at IS NULL OR c.expires_at > now())
        AND c.barangay_id IS NULL
      AND (NOT (coalesce(c.metadata,'{}'::jsonb) ? 'verified_legal_source_id')
        OR EXISTS (SELECT 1 FROM public.verified_legal_sources v
          WHERE v.id::text = c.metadata->>'verified_legal_source_id'
            AND v.status='Published' AND v.verified_at IS NOT NULL
            AND regexp_replace(trim(c.content), '\s+', ' ', 'g') = regexp_replace(trim(v.summary), '\s+', ' ', 'g')))
    ORDER BY e.embedding <=> query_embedding
    LIMIT LEAST(GREATEST(match_count, 1), 100);
END;
$$;

CREATE OR REPLACE FUNCTION public.keyword_search_chunks(search_term text, match_count int)
RETURNS TABLE (
    id uuid,
    doc_id text,
    chunk_index int,
    content text,
    metadata jsonb,
    source_type knowledge_source_type,
    source_domain text,
    trust_level knowledge_trust_level,
    published_at timestamptz,
    rank float4
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, extensions
AS $$
    SELECT
        c.id,
        c.doc_id::text AS doc_id,
        c.chunk_index,
        c.content,
        c.metadata,
        c.source_type,
        c.source_domain,
        c.trust_level,
        c.published_at,
        ts_rank(c.fts_vector, websearch_to_tsquery('english', regexp_replace(search_term, '\m(?:republic\s+act|r\s*\.?\s*a\.?)\s*(?:no\.?\s*)?([0-9]{3,6})\M', 'RA \1', 'gi'))) AS rank
    FROM public.knowledge_chunks c
    JOIN public.knowledge_docs d ON d.id::text = c.doc_id::text
    WHERE c.fts_vector @@ websearch_to_tsquery('english', regexp_replace(search_term, '\m(?:republic\s+act|r\s*\.?\s*a\.?)\s*(?:no\.?\s*)?([0-9]{3,6})\M', 'RA \1', 'gi'))
      AND d.status = 'active'
      AND d.audience = 'public'
      AND c.audience = 'public'
      AND c.publication_status = 'approved'
      AND (c.effective_from IS NULL OR c.effective_from <= now())
      AND (c.expires_at IS NULL OR c.expires_at > now())
      AND c.barangay_id IS NULL
      AND (NOT (coalesce(c.metadata,'{}'::jsonb) ? 'verified_legal_source_id')
        OR EXISTS (SELECT 1 FROM public.verified_legal_sources v
          WHERE v.id::text = c.metadata->>'verified_legal_source_id'
            AND v.status='Published' AND v.verified_at IS NOT NULL
            AND regexp_replace(trim(c.content), '\s+', ' ', 'g') = regexp_replace(trim(v.summary), '\s+', ' ', 'g')))
    ORDER BY rank DESC
    LIMIT LEAST(GREATEST(match_count, 1), 100);
$$;

CREATE OR REPLACE FUNCTION public.match_knowledge_chunks (
    query_embedding vector(3072),
    match_threshold float,
    match_count int
)
RETURNS TABLE (
    id uuid,
    doc_id text,
    chunk_index int,
    content text,
    metadata jsonb,
    source_type knowledge_source_type,
    source_domain text,
    trust_level knowledge_trust_level,
    published_at timestamptz,
    similarity float
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, extensions
AS $$
    SELECT
        c.id,
        c.doc_id::text AS doc_id,
        c.chunk_index,
        c.content,
        c.metadata,
        c.source_type,
        c.source_domain,
        c.trust_level,
        c.published_at,
        1 - (c.embedding <=> query_embedding) AS similarity
    FROM public.knowledge_chunks c
    JOIN public.knowledge_docs d ON d.id::text = c.doc_id::text
    WHERE c.embedding IS NOT NULL
      AND 1 - (c.embedding <=> query_embedding) > match_threshold
      AND d.status = 'active'
      AND d.audience = 'public'
      AND c.audience = 'public'
      AND c.publication_status = 'approved'
      AND (c.effective_from IS NULL OR c.effective_from <= now())
      AND (c.expires_at IS NULL OR c.expires_at > now())
      AND c.barangay_id IS NULL
      AND (NOT (coalesce(c.metadata,'{}'::jsonb) ? 'verified_legal_source_id')
        OR EXISTS (SELECT 1 FROM public.verified_legal_sources v
          WHERE v.id::text = c.metadata->>'verified_legal_source_id'
            AND v.status='Published' AND v.verified_at IS NOT NULL
            AND regexp_replace(trim(c.content), '\s+', ' ', 'g') = regexp_replace(trim(v.summary), '\s+', ' ', 'g')))
    ORDER BY c.embedding <=> query_embedding
    LIMIT LEAST(GREATEST(match_count, 1), 100);
$$;

-- These RPCs are callable only with the backend service role. In particular,
-- no anon/authenticated client can bypass table RLS through a public RPC.
REVOKE ALL ON FUNCTION public.match_knowledge_embeddings_gemini(vector, double precision, integer, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.match_knowledge_embeddings_local(vector, double precision, integer, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.keyword_search_chunks(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.match_knowledge_chunks(vector, double precision, integer) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.match_knowledge_embeddings_gemini(vector, double precision, integer, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.match_knowledge_embeddings_local(vector, double precision, integer, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.keyword_search_chunks(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.match_knowledge_chunks(vector, double precision, integer) TO service_role;

-- Accurate indexing progress; no vectors or document contents leave this RPC.
CREATE OR REPLACE FUNCTION public.knowledge_index_status(p_doc_ids uuid[])
RETURNS TABLE(doc_id uuid,total_chunks bigint,indexed_chunks bigint,pending_jobs bigint,failed_jobs bigint,approved_chunks bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,extensions AS $$
  WITH chunks AS (
    SELECT c.id,c.doc_id::text AS document_id,c.publication_status,
      c.fts_vector IS NOT NULL AND (
        EXISTS(SELECT 1 FROM public.knowledge_embeddings_gemini e WHERE e.chunk_id=c.id AND e.content_hash=c.content_hash AND e.embedding_space_id='gemini-embedding-2-v1' AND vector_dims(e.embedding)=3072)
        OR EXISTS(SELECT 1 FROM public.knowledge_embeddings_local e WHERE e.chunk_id=c.id AND e.content_hash=c.content_hash AND e.embedding_space_id='all-minilm-l6-v2-v1' AND vector_dims(e.embedding)=384)
      ) AS indexed
    FROM public.knowledge_chunks c WHERE c.doc_id::text IN (SELECT x::text FROM unnest(p_doc_ids) x)
  )
  SELECT d.id,count(c.id),count(c.id) FILTER(WHERE c.indexed),
    (SELECT count(*) FROM public.ingestion_jobs j WHERE j.document_id=d.id AND j.status IN ('PENDING','PROCESSING','RETRY_PENDING')),
    (SELECT count(*) FROM public.ingestion_jobs j WHERE j.document_id=d.id AND j.status='DEAD_LETTER'),
    count(c.id) FILTER(WHERE c.publication_status='approved')
  FROM public.knowledge_docs d LEFT JOIN chunks c ON c.document_id=d.id::text
  WHERE d.id=ANY(p_doc_ids) GROUP BY d.id;
$$;
REVOKE ALL ON FUNCTION public.knowledge_index_status(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.knowledge_index_status(uuid[]) TO service_role;

COMMIT;
