"""Durable bounded embedding jobs. Published documents remain immutable."""
import logging
import hashlib
import math
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any, Optional
from supabase import Client
from .manager import EmbeddingProviderManager
from services.supabase_service import get_supabase_client
from core.config import settings

logger = logging.getLogger(__name__)
DIMENSIONS = {"gemini": 3072, "local": 384}


def validate_embedding_batch(response, provider, count: int) -> None:
    dim = DIMENSIONS.get(provider.name)
    if dim is None or provider.dimension != dim or response.provider != provider.name or response.dimension != dim:
        raise ValueError("Embedding provider or dimension mismatch")
    if response.model != {"local":"all-MiniLM-L6-v2","gemini":"gemini-embedding-2"}[provider.name]:
        raise ValueError("Embedding model mismatch")
    if len(response.embeddings) != count:
        raise ValueError("Embedding count mismatch")
    for vector in response.embeddings:
        if len(vector) != dim or any(not isinstance(v,(int,float)) or not math.isfinite(v) for v in vector) or not any(vector):
            raise ValueError("Invalid embedding vector")


def utc_now():
    return datetime.now(timezone.utc).isoformat()


class EmbeddingQueue:
    def __init__(self, manager: EmbeddingProviderManager):
        self.manager = manager
        self.supabase: Client = get_supabase_client()
        self.max_retries = 5
        self.batch_size = 4

    def _provider(self, target_space=None):
        if target_space:
            provider = next((p for p in self.manager.providers.values() if p.space_id == target_space), None)
            if provider is None:
                raise ValueError("Unknown embedding space")
            return provider
        try:
            return self.manager.get_primary_provider()
        except RuntimeError:
            provider = self.manager.get_provider(settings.EMBEDDING_PROVIDER_PRIMARY)
            if provider is None:
                raise
            return provider

    def add_jobs(self, document_id: str, chunks: List[Dict[str, Any]], target_space=None, retry_failed=False):
        provider = self._provider(target_space)
        if provider.name not in DIMENSIONS:
            raise ValueError("Unsupported embedding provider")
        ids = list(dict.fromkeys(str(c["id"]) for c in chunks))
        for offset in range(0,len(ids),50):
            batch = ids[offset:offset+50]
            rows = self.supabase.table("knowledge_chunks").select("id,content_hash").eq("doc_id",document_id).in_("id",batch).execute().data or []
            hashes = {str(c["id"]):c["content_hash"] for c in rows if c.get("content_hash")}
            vectors = self.supabase.table(f"knowledge_embeddings_{provider.name}").select("chunk_id,content_hash,embedding_space_id,dimension").in_("chunk_id",batch).execute().data or []
            ready = {str(e["chunk_id"]) for e in vectors if e.get("embedding_space_id")==provider.space_id and e.get("dimension")==provider.dimension and hashes.get(str(e["chunk_id"])) and hashes[str(e["chunk_id"])]==e.get("content_hash")}
            needed = [cid for cid in batch if cid in hashes and cid not in ready]
            if not needed:
                continue
            jobs = [{"document_id":document_id,"chunk_id":cid,"embedding_space_id":provider.space_id,"provider":provider.name,"status":"PENDING"} for cid in needed]
            self.supabase.table("ingestion_jobs").upsert(jobs,on_conflict="chunk_id,embedding_space_id",ignore_duplicates=True).execute()
            reset = ["COMPLETED","DEAD_LETTER","RETRY_PENDING"] if retry_failed else ["COMPLETED"]
            self.supabase.table("ingestion_jobs").update({"status":"PENDING","retry_count":0,"error_type":None,"started_at":None,"completed_at":None}).in_("chunk_id",needed).eq("embedding_space_id",provider.space_id).in_("status",reset).execute()

    def enqueue_document(self, document_id: str, target_space=None, retry_failed=False):
        chunks = self.supabase.table("knowledge_chunks").select("id").eq("doc_id",document_id).order("chunk_index").limit(200).execute().data or []
        if not chunks:
            raise ValueError("Document has no stored chunks")
        self.add_jobs(document_id,chunks,target_space,retry_failed)

    def process_queue(self, document_id: Optional[str]=None, max_batches: int=20):
        stale = (datetime.now(timezone.utc)-timedelta(minutes=10)).isoformat()
        query = self.supabase.table("ingestion_jobs").update({"status":"RETRY_PENDING","error_type":"STALE_LEASE"}).eq("status","PROCESSING").lt("started_at",stale)
        if document_id:
            query = query.eq("document_id",document_id)
        query.execute()
        attempted = set()
        for _ in range(max(0,min(max_batches,20))):
            query = self.supabase.table("ingestion_jobs").select("job_id,chunk_id,embedding_space_id,provider,retry_count,status").in_("status",["PENDING","RETRY_PENDING"])
            if document_id:
                query = query.eq("document_id",document_id)
            if attempted:
                query = query.not_.in_("job_id",sorted(attempted))
            jobs = query.order("created_at").limit(self.batch_size).execute().data or []
            if not jobs:
                break
            spaces = {}
            for job in jobs:
                attempted.add(str(job["job_id"]))
                claimed = self.supabase.table("ingestion_jobs").update({"status":"PROCESSING","started_at":utc_now()}).eq("job_id",job["job_id"]).eq("status",job["status"]).execute().data or []
                if claimed:
                    spaces.setdefault(job["embedding_space_id"],[]).append({**job,"started_at":claimed[0]["started_at"]})
            for space_id,batch in spaces.items():
                if not self._execute_embedding(space_id,batch):
                    return

    def _execute_embedding(self, space_id, jobs) -> bool:
        try:
            provider = self._provider(space_id)
            if any(j["provider"]!=provider.name for j in jobs):
                raise ValueError("Job provider mismatch")
            ensure_loaded = getattr(provider,"ensure_loaded",None)
            if not provider.is_available() and callable(ensure_loaded):
                ensure_loaded()
            if not provider.is_available():
                raise RuntimeError("Embedding provider unavailable")
            rows = self.supabase.table("knowledge_chunks").select("id,content,content_hash").in_("id",[j["chunk_id"] for j in jobs]).execute().data or []
            chunks = {str(c["id"]):c for c in rows}
            valid = []
            for job in jobs:
                if str(job["chunk_id"]) not in chunks:
                    self._fail(job,"CHUNK_MISSING",terminal=True)
                else:
                    valid.append(job)
            if not valid:
                return True
            response = self.manager.embed_for_space([chunks[str(j["chunk_id"])]["content"] for j in valid],space_id)
            validate_embedding_batch(response,provider,len(valid))
            for job,vector in zip(valid,response.embeddings):
                chunk = chunks[str(job["chunk_id"])]
                if chunk.get("content_hash") != hashlib.sha256(chunk["content"].encode("utf-8")).hexdigest():
                    raise ValueError("Chunk content hash mismatch")
                self.supabase.table(f"knowledge_embeddings_{provider.name}").upsert({
                    "chunk_id":job["chunk_id"],"embedding_space_id":space_id,"provider":provider.name,
                    "model":response.model,"model_version":"v1","dimension":provider.dimension,
                    "content_hash":chunk["content_hash"],"embedding":vector,
                },on_conflict="chunk_id").execute()
                self.supabase.table("ingestion_jobs").update({"status":"COMPLETED","completed_at":utc_now(),"error_type":None}).eq("job_id",job["job_id"]).eq("status","PROCESSING").eq("started_at",job["started_at"]).execute()
            return True
        except Exception as error:
            err_name = type(error).__name__
            err_text = str(error).lower()
            is_quota = (
                "quota" in err_name.lower()
                or "429" in err_text
                or "too many requests" in err_text
                or "rate limit" in err_text
                or "cooling down" in err_text
            )
            logger.warning("Embedding batch failed (%s)", err_name)
            for job in jobs:
                self._fail(job, err_name, preserve_retries=is_quota)
            return not is_quota

    def _fail(self,job,error_type,terminal=False,preserve_retries=False):
        current_retries = job.get("retry_count") or 0
        retries = current_retries if preserve_retries else current_retries + 1
        self.supabase.table("ingestion_jobs").update({
            "status":"DEAD_LETTER" if terminal or (not preserve_retries and retries>=self.max_retries) else "RETRY_PENDING",
            "error_type":error_type,"retry_count":retries,"started_at":None,
        }).eq("job_id",job["job_id"]).eq("status","PROCESSING").eq("started_at",job["started_at"]).execute()
