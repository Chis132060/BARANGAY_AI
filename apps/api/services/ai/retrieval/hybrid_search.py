import logging
import re
from services.ai.embeddings.queue import validate_embedding_batch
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
            validate_embedding_batch(response, provider, 1)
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

            # Equal dimensions do not establish a compatible vector space.
            # Never mix unversioned legacy embeddings into provider search.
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
                "id,doc_id,audience,publication_status,effective_from,expires_at,barangay_id,metadata"
            ).in_("id", ids).execute().data or []
            doc_ids = list({str(chunk["doc_id"]) for chunk in chunks if chunk.get("doc_id")})
            if not doc_ids:
                return []
            parents = self.supabase.table("knowledge_docs").select(
                "id,audience,status,title,source_reference,file_url"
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
            parent_by_id={str(d["id"]):d for d in parents}
            chunk_by_id={str(c["id"]):c for c in chunks}
            result=[]
            for row in rows:
                cid=str(row.get("id") or row.get("chunk_id"))
                if cid not in allowed_chunks: continue
                doc_id=allowed_chunks[cid]
                parent=parent_by_id[doc_id]
                result.append({**row,"doc_id":doc_id,"metadata":chunk_by_id[cid].get("metadata"),
                    "document_title":parent.get("title"),"document_source":parent.get("source_reference") or parent.get("file_url")})
            return result
        except Exception:
            logger.warning("Could not verify current knowledge visibility; retrieval failed closed.")
            return []

    @staticmethod
    def keyword_queries(query: str, expanded_query: str = "") -> List[str]:
        # Preserve identifiers and original word order. Do not force all
        # translated/expanded synonyms into one conjunctive search.
        acts = list(dict.fromkeys(re.findall(r"\b(?:r\s*\.?\s*a\s*\.?|republic\s+act)\s*(?:no\.?\s*)?(\d{3,6})\b", query, re.I)))
        if acts:
            return ["RA " + number for number in acts[:5]]
        cleaned = re.sub(r"^(?:(?:what (?:is|are)|can you explain|tell me about|explain|how (?:do|can) i|unsa(?:y)? (?:ang|pasabot sa)|ano ang|ano ang ibig sabihin ng|paano ang)\s+)", "", query.strip(), flags=re.I).strip(" ?!.")
        # Extract meaningful non-stopword terms (stripping common Filipino/Cebuano/English filler words)
        # so websearch_to_tsquery('english', ...) matches English/Taglish chunks even without vector fallback.
        stop = {
            "ano", "anong", "ang", "mga", "saan", "ako", "puwede", "puwedeng", "pwede", "pwedeng", "humingi", "ng",
            "sa", "na", "at", "ay", "o", "para", "kung", "may", "kapag", "paano", "papaano", "sino", "sinong", "bakit",
            "kailan", "gagawin", "gawin", "kumuha", "tungkol", "ilalim", "pagkakaiba", "kaso", "dito", "doon", "ni",
            "nang", "ko", "mo", "mong", "po", "opo", "ba", "akong", "ibang", "tanong", "naman", "lang", "din", "rin",
            "kasi", "pero", "tapos", "gusto", "meron", "wala", "kaya", "makakaya", "magagawa", "tulong",
            "sumasakop", "sakop", "batas", "balaod", "anak", "namin", "naming", "libre", "bawal", "ito", "iyan",
            "unsa", "unsay", "asa", "unsaon", "kinsa", "ngano", "nganong", "ug", "og", "nga", "nimo", "nako",
            "kanimo", "buhaton", "mahimo", "dinhi", "didto", "adunay", "naa", "dili", "ubos", "mahitungod", "balay",
            "what", "does", "the", "are", "for", "how", "can", "you", "about", "with", "from", "that", "this",
            "under", "cover", "prohibit", "between", "and", "or", "is", "in", "of", "to", "a", "an", "my", "me",
            "act", "law", "laws", "code", "republic", "philippines", "philippine", "section", "article", "ordinance",
            "revised", "expanded", "comprehensive", "national", "local", "program", "management", "assistance",
        }
        tokens = [t for t in re.findall(r"[A-Za-z0-9-]+", cleaned) if len(t) >= 2 and t.lower() not in stop]
        variants = [query.strip(), cleaned]
        if expanded_query and expanded_query.strip() != query.strip():
            # Prioritize specific expanded Republic Act identifiers and discriminative official terms
            # BEFORE broad raw-token OR queries so exact statutory matches never get crowded out.
            added_tail = expanded_query[len(query):].strip() if expanded_query.startswith(query) else expanded_query
            expanded_acts = list(dict.fromkeys(re.findall(r"\bRA\s+(\d{3,6})\b", added_tail, re.I)))
            if expanded_acts:
                variants.append(" OR ".join(f'"RA {n}"' for n in expanded_acts[:3]))
            added_tokens = [
                t for t in re.findall(r"[A-Za-z0-9-]+", added_tail)
                if len(t) >= 3 and t.lower() not in stop and t.upper() != "RA" and not t.isdigit()
            ]
            if added_tokens:
                variants.append(" OR ".join(dict.fromkeys(added_tokens[:6])))
            variants.append(expanded_query.strip())
        if tokens:
            if len(tokens) >= 2:
                variants.append(" OR ".join(dict.fromkeys(tokens[:6])))
            else:
                variants.append(tokens[0])
        return list(dict.fromkeys(v for v in variants if v))[:6]

    async def _keyword_search(self, query: str, limit: int = 20, expanded_query: str = "") -> List[Dict[str, Any]]:
        """Exact full-text retrieval; statutory identifiers are language independent."""
        try:
            terms = self.keyword_queries(query, expanded_query)
            matches = {}
            for term in terms[:6]:
                response = self.supabase.rpc("keyword_search_chunks", {"search_term": term, "match_count": limit}).execute()
                for row in self._filter_public_active_chunks(response.data or []):
                    if float(row.get("rank") or 0) > 0:
                        matches[str(row.get("id") or row.get("chunk_id"))] = {**row, "lexical_match": True}
            return list(matches.values())
        except Exception as error:
            logger.warning("Keyword retrieval unavailable (%s)",type(error).__name__)
            return []

    async def retrieve(self, query: str, top_k: int = 8, expanded_query: str = "") -> List[Dict[str, Any]]:
        """
        1. Fetch candidates from Vector Search
        2. Fetch candidates from Keyword Search
        3. Merge & Deduplicate
        4. Rerank
        """
        # Fetch both concurrently (in a real async environment we use asyncio.gather)
        # Supabase python client is mostly sync right now, but wrapped in async.
        vector_results = await self._vector_search(expanded_query or query, limit=30)
        keyword_results = await self._keyword_search(query, limit=20, expanded_query=expanded_query)
        
        # Normalize provider-specific RPC shapes before merging. Vector RPCs
        # return chunk_id; legacy keyword search implementations may return id.
        merged_dict: Dict[str, Dict[str, Any]] = {}
        for raw_chunk in [*keyword_results, *vector_results]:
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
            merged["lexical_match"] = bool(existing.get("lexical_match") or chunk.get("lexical_match"))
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

        # Deterministic hybrid relevance scoring (crucial when local CrossEncoder DLL is unavailable).
        # Boosts exact statutory/title matches, expanded terminology overlap, FTS rank, and vector similarity.
        scoring_text = (expanded_query or query or "").lower()
        target_acts = set(re.findall(r"\b(?:ra|r\.?\s*a\.?|republic\s+act)\s*(?:no\.?\s*)?(\d{3,6})\b", scoring_text, re.I))
        target_terms = {
            t for t in re.findall(r"[a-z0-9-]{3,}", scoring_text)
            if t not in {
                "the", "and", "for", "with", "that", "this", "from", "what", "how", "are",
                "ang", "mga", "para", "kung", "ano", "anong", "paano", "saan", "unsa", "unsay",
                "act", "law", "code", "republic", "philippines", "section", "article", "batas", "balaod",
            }
        }

        def _hybrid_score(c: Dict[str, Any]) -> float:
            title = str(c.get("document_title") or "").lower()
            content = str(c.get("content") or "")[:600].lower()
            score = float(c.get("similarity") or 0.0) * 2.0 + float(c.get("rank") or 0.0)
            for num in target_acts:
                if f"ra {num}" in title or f"republic act no. {num}" in title or f" {num}" in title:
                    score += 5.0
                elif f"ra {num}" in content or f"republic act no. {num}" in content:
                    score += 2.5
            title_hits = sum(1 for t in target_terms if t in title)
            content_hits = sum(1 for t in target_terms if t in content)
            score += title_hits * 1.4 + min(content_hits, 6) * 0.3
            return score

        candidates.sort(key=_hybrid_score, reverse=True)

        reranked = reranker.rerank(query, candidates, top_k=top_k)
        for rank, chunk in enumerate(reranked):
            chunk["retrieval_rank"] = rank
        return reranked

# Singleton
hybrid_retriever = HybridRetriever()
