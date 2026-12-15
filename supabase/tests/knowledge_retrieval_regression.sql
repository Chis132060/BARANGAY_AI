-- Run after knowledge_retrieval_fixture.sql and the forward RAG migration on an empty disposable DB.

DO $$ BEGIN
 IF (SELECT count(*) FROM public.keyword_search_chunks('RA 76543',20))<>1 OR (SELECT count(*) FROM public.keyword_search_chunks('Republic Act No. 76543',20))<>1 THEN RAISE EXCEPTION 'law aliases / index backfill failed'; END IF;
 IF (SELECT count(*) FROM public.keyword_search_chunks('Synthetic reference',20))<>1 THEN RAISE EXCEPTION 'unreviewed or private chunks leaked'; END IF;
END $$;
INSERT INTO public.knowledge_embeddings_gemini(chunk_id,content_hash,embedding_space_id,embedding)
SELECT id,content_hash,'gemini-embedding-2-v1',array_fill(0.01::real,ARRAY[3072])::vector FROM public.knowledge_chunks;
INSERT INTO public.knowledge_embeddings_local(chunk_id,content_hash,embedding_space_id,embedding)
SELECT id,content_hash,'all-minilm-l6-v2-v1',array_fill(0.01::real,ARRAY[384])::vector FROM public.knowledge_chunks;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.match_knowledge_embeddings_gemini(array_fill(0.01::real,ARRAY[3072])::vector,0.3,20))<>1 THEN RAISE EXCEPTION 'Gemini RPC failed'; END IF;
 IF (SELECT count(*) FROM public.match_knowledge_embeddings_local(array_fill(0.01::real,ARRAY[384])::vector,0.3,20))<>1 THEN RAISE EXCEPTION 'local RPC failed'; END IF;
 IF has_function_privilege('anon','public.keyword_search_chunks(text,integer)','EXECUTE') THEN RAISE EXCEPTION 'retrieval functions exposed'; END IF;
END $$;
INSERT INTO public.knowledge_docs(id,title,status,audience,revision_of) VALUES ('f2000000-0000-4000-8000-000000000004','Revised reference','draft','public','f2000000-0000-4000-8000-000000000001');
SELECT public.store_knowledge_draft('f2000000-0000-4000-8000-000000000004','Updated synthetic document.','["Updated synthetic document."]');
SELECT public.store_knowledge_draft('f2000000-0000-4000-8000-000000000004','Updated synthetic document.','["Updated synthetic document."]');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.knowledge_chunks WHERE doc_id='f2000000-0000-4000-8000-000000000004')<>1 THEN RAISE EXCEPTION 'duplicate chunks'; END IF;
 BEGIN PERFORM public.set_knowledge_publication('f2000000-0000-4000-8000-000000000004','active'); RAISE EXCEPTION 'published without embeddings';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Indexing is incomplete; retry before activation' THEN RAISE; END IF; END;
 IF (SELECT status FROM public.knowledge_docs WHERE id='f2000000-0000-4000-8000-000000000001')<>'active' THEN RAISE EXCEPTION 'old revision lost'; END IF;
END $$;
INSERT INTO public.knowledge_embeddings_local(chunk_id,content_hash,embedding_space_id,embedding)
SELECT id,content_hash,'all-minilm-l6-v2-v1',array_fill(0.01::real,ARRAY[384])::vector FROM public.knowledge_chunks WHERE doc_id='f2000000-0000-4000-8000-000000000004';
SELECT public.set_knowledge_publication('f2000000-0000-4000-8000-000000000004','active');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.keyword_search_chunks('RA 76543',20))<>0 OR (SELECT count(*) FROM public.keyword_search_chunks('Updated synthetic document',20))<>1 THEN RAISE EXCEPTION 'revision swap failed'; END IF;
END $$;
SELECT public.set_knowledge_publication('f2000000-0000-4000-8000-000000000004','archived');
DO $$ BEGIN IF (SELECT count(*) FROM public.keyword_search_chunks('Updated synthetic document',20))<>0 THEN RAISE EXCEPTION 'archive leaked'; END IF; END $$;
SELECT public.set_knowledge_publication('f2000000-0000-4000-8000-000000000004','active');
DO $$ BEGIN IF (SELECT count(*) FROM public.keyword_search_chunks('Updated synthetic document',20))<>1 THEN RAISE EXCEPTION 'restore failed'; END IF; END $$;

DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.knowledge_index_status(ARRAY['f2000000-0000-4000-8000-000000000004'::uuid]) s WHERE s.total_chunks=1 AND s.indexed_chunks=1 AND s.approved_chunks=1 AND s.pending_jobs=0 AND s.failed_jobs=0) THEN RAISE EXCEPTION 'index status mismatch'; END IF;
 IF has_function_privilege('authenticated','public.knowledge_index_status(uuid[])','EXECUTE') THEN RAISE EXCEPTION 'index status exposed'; END IF;
END $$;
