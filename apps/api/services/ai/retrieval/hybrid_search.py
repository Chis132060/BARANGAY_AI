import logging
from datetime import datetime, timezone
from typing import List, Dict, Any
from services.supabase_service import get_supabase_client
from services.ai.embeddings import embedding_manager
from services.ai.retrieval.reranker import reranker
from services.ai.retrieval.result_normalizer import normalize_retrieval_result

logger = logging.getLogger(__name__)

class HybridRetriever:
    """
    Coordinates semantic vector search and exact keyword search, merging the results 
    and passing them through a Cross-Encoder reranker.
    """
    def __init__(self):
        self.supabase = get_supabase_client()

    async def _vector_search(self, query: str, limit: int = 20, threshold: float = 0.3) -> List[Dict[str, Any]]:
        """Perform dense semantic search using pgvector."""
        try:
            provider = embedding_manager.get_primary_provider()
            if not provider:
                logger.warning("No active embedding provider. Skipping vector search.")
                return []
            # Embed query in the active vector space
            response = embedding_manager.embed_for_space([query], provider.space_id)
            query_embedding = response.embeddings[0]

            rows: List[Dict[str, Any]] = []
            rpc_name = f"match_knowledge_embeddings_{provider.name}"
            try:
                db_response = self.supabase.rpc(
                    rpc_name,
                    {"query_embedding": query_embedding, "match_threshold": threshold, "match_count": limit}
                ).execute()
                rows = db_response.data or []
            except Exception as rpc_err:
                logger.warning(f"Primary vector RPC {rpc_name} unavailable, falling back: {rpc_err}")

            if not rows and len(query_embedding) == 3072:
                legacy_res = self.supabase.rpc(
                    "match_knowledge_chunks",
                    {"query_embedding": query_embedding, "match_threshold": threshold, "match_count": limit}
                ).execute()
                rows = legacy_res.data or []

            return self._filter_public_active_chunks(rows)
        except Exception as e:
            logger.error(f"Vector search failed: {e}")
            return []

    def _filter_public_active_chunks(self, rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Recheck every candidate against current chunk AND parent visibility.

        Legacy vector and keyword RPCs may omit access fields. Never infer
        approval from model metadata or from a parent document alone.
        """
        ids = list({str(row.get("id") or row.get("chunk_id")) for row in rows
                    if row.get("id") or row.get("chunk_id")})
        if not ids:
            return []
        try:
            chunks = self.supabase.table("knowledge_chunks").select(
                "id,doc_id,audience,publication_status,effective_from,expires_at,barangay_id"
            ).in_("id", ids).execute().data or []
            doc_ids = list({str(chunk["doc_id"]) for chunk in chunks if chunk.get("doc_id")})
            if not doc_ids:
                return []
            parents = self.supabase.table("knowledge_docs").select(
                "id,audience,status"
            ).in_("id", doc_ids).execute().data or []
            allowed_docs = {str(doc["id"]) for doc in parents
                            if doc.get("audience") == "public" and doc.get("status") == "active"}
            now = datetime.now(timezone.utc)

            def current(value, starts):
                if value is None:
                    return True
                date = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
                return date <= now if starts else date > now

            allowed_chunks = {
                str(chunk["id"]): str(chunk["doc_id"]) for chunk in chunks
                if str(chunk.get("doc_id")) in allowed_docs
                and chunk.get("audience") == "public"
                and chunk.get("publication_status") == "approved"
                and chunk.get("barangay_id") is None
                and current(chunk.get("effective_from"), True)
                and current(chunk.get("expires_at"), False)
            }
            return [{**row, "doc_id": allowed_chunks[str(row.get("id") or row.get("chunk_id"))]}
                    for row in rows if str(row.get("id") or row.get("chunk_id")) in allowed_chunks]
        except Exception:
            logger.warning("Could not verify current knowledge visibility; retrieval failed closed.")
            return []

    async def _keyword_search(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        """
        Perform exact keyword / full-text search.
        Requires a PostgreSQL text search index or ILIKE fallback.
        For simplicity, we use a basic Supabase textSearch if available, or just fetch recent.
        In production, a dedicated RPC `keyword_search_chunks` should be used.
        """
        try:
            db_response = self.supabase.rpc("keyword_search_chunks", {"search_term": query, "match_count": limit}).execute()
            rows = self._filter_public_active_chunks(db_response.data or [])
            # Exact full-text results need a bounded relevance score even when
            # the embedding provider is offline. The RPC has already matched
            # all query terms; keep trust/freshness checks downstream.
            return [{**row, "similarity": 0.72} for row in rows if float(row.get("rank") or 0) > 0]
        except Exception as e:
            # It's highly likely the RPC doesn't exist yet, catch and ignore
            logger.debug(f"Keyword search RPC not found or failed, skipping: {e}")
            return []

    async def retrieve(self, query: str, top_k: int = 8) -> List[Dict[str, Any]]:
        """
        1. Fetch candidates from Vector Search
        2. Fetch candidates from Keyword Search
        3. Merge & Deduplicate
        4. Rerank
        """
        # Fetch both concurrently (in a real async environment we use asyncio.gather)
        # Supabase python client is mostly sync right now, but wrapped in async.
        vector_results = await self._vector_search(query, limit=30)
        keyword_results = await self._keyword_search(query, limit=20)
        
        # Normalize provider-specific RPC shapes before merging. Vector RPCs
        # return chunk_id; legacy keyword search implementations may return id.
        merged_dict: Dict[str, Dict[str, Any]] = {}
        for raw_chunk in [*vector_results, *keyword_results]:
            chunk = normalize_retrieval_result(raw_chunk)
            if chunk is None:
                logger.warning("Skipping retrieval row without a chunk identifier.")
                continue

            chunk_id = chunk["id"]
            existing = merged_dict.get(chunk_id)
            if existing is None:
                merged_dict[chunk_id] = chunk
                continue

            # Merge metadata from both channels and keep the strongest similarity.
            merged = {**existing, **chunk}
            scores = [
                value for value in (existing.get("similarity"), chunk.get("similarity"))
                if isinstance(value, (int, float))
            ]
            if scores:
                merged["similarity"] = max(scores)
            merged_dict[chunk_id] = merged

        candidates = list(merged_dict.values())
        if not candidates:
            return []

        reranked = reranker.rerank(query, candidates, top_k=top_k)
        for rank, chunk in enumerate(reranked):
            chunk["retrieval_rank"] = rank
        return reranked

# Singleton
hybrid_retriever = HybridRetriever()
