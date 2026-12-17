"""Shared draft pipeline for the API and durable worker."""
import logging
from typing import List, Optional

logger = logging.getLogger(__name__)

def _chunk_document(text: str, chunk_size: int = 1800, overlap: int = 220) -> List[str]:
    """Split a document into deterministic, overlapping chunks for RAG."""
    normalized = "\n".join(line.rstrip() for line in text.splitlines()).strip()
    if not normalized:
        return []

    chunks: List[str] = []
    start = 0
    while start < len(normalized):
        end = min(start + chunk_size, len(normalized))
        if end < len(normalized):
            paragraph_break = normalized.rfind("\n\n", start, end)
            if paragraph_break > start + (chunk_size // 2):
                end = paragraph_break
        chunks.append(normalized[start:end].strip())
        if end >= len(normalized):
            break
        start = max(end - overlap, start + 1)
    return [chunk for chunk in chunks if chunk]

def build_stored_summary(text: str, max_chars: int = 1400) -> str:
    """Create a deterministic, extractive summary from the document's opening text."""
    normalized = "\n".join(line.rstrip() for line in (text or "").splitlines()).strip()
    if not normalized:
        return ""
    if len(normalized) <= max_chars:
        return normalized
    cutoff = normalized[:max_chars]
    para = cutoff.rfind("\n\n")
    sentence = cutoff.rfind(". ")
    cut = para if para > max_chars // 2 else (sentence + 1 if sentence > max_chars // 2 else max_chars)
    return cutoff[:cut].strip() + "…"


async def ingest_document(db, doc_id: str, text: str, metadata: Optional[dict] = None) -> int:
    """Atomically store the draft and its chunks. Queueing never publishes text."""
    evidence=metadata or {}
    page_numbers=[]
    if evidence.get("original_sha256") and evidence.get("pages"):
        document_chunks=[]
        for number,page in enumerate(evidence["pages"],1):
            chunks=_chunk_document(page)
            document_chunks.extend(chunks)
            page_numbers.extend([number]*len(chunks))
    else:
        document_chunks=_chunk_document(text)
        page_numbers=[None]*len(document_chunks)
    if not document_chunks:
        return 0
    args={"p_doc_id":doc_id,"p_text":text.strip(),"p_chunks":document_chunks}
    if evidence.get("original_sha256"):
        args.update(p_pages=page_numbers,p_evidence={k:v for k,v in evidence.items() if k not in {"text","pages"}})
        result=db.rpc("store_knowledge_original_draft",args).execute().data
    else:
        result=db.rpc("store_knowledge_draft",args).execute().data
    if not isinstance(result, int) or result != len(document_chunks):
        raise RuntimeError("Draft ingestion did not verify stored chunk count")
    # Persist a reusable summary for instant document previews when no description exists yet.
    summary = build_stored_summary(text)
    if summary:
        try:
            db.table("knowledge_docs").update({"description": summary}).eq("id", doc_id).is_("description", "null").execute()
        except Exception as error:
            logger.warning("Could not persist stored summary (%s)", type(error).__name__)
    # Indexing is separately retryable. No draft is published by this action.
    from services.ai.embeddings import embedding_manager
    from services.ai.embeddings.queue import EmbeddingQueue
    import asyncio
    def index():
        queue = EmbeddingQueue(embedding_manager)
        queue.enqueue_document(doc_id)
        queue.process_queue(document_id=doc_id, max_batches=5)
    try:
        await asyncio.to_thread(index)
    except Exception as error:
        logger.warning("Draft stored; indexing requires retry (%s)", type(error).__name__)
    return result

