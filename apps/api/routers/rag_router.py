from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field
from typing import List, Optional
from uuid import UUID
import logging
from services.urgent_safety import urgent_safety_reply

from core.auth import enforce_chat_quota, require_document_manager, require_user
from services.orchestrator import rag_service
from services.audit_service import audit_service
from services.ai.usage_tracking import begin_usage_tracking, finish_usage_tracking, format_model_label
from services.supabase_service import get_supabase_client
from services.ingestion.original_extractor import canonical_result_for_draft

router = APIRouter()
logger = logging.getLogger(__name__)


# â”€â”€ Request / Response Models â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

class IngestRequest(BaseModel):
    doc_id: str
    text: str
    metadata: Optional[dict] = {}


class ChatRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=4000)
    session_id: Optional[str] = None
    user_id: Optional[str] = None  # ignored; identity is derived from the verified token
    language: str = "tgl"


class ChatResponse(BaseModel):
    answer: str
    citations: List[str]
    context_used: bool
    flagged: bool
    latency_ms: int
    form_type: Optional[str] = None
    form_schema: Optional[dict] = None
    audit_recorded: bool = False
    model_used: Optional[str] = None


# â”€â”€ Endpoints â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

def knowledge_document(db, doc_id, actor_role):
    result = db.table("knowledge_docs").select(
        "id,title,source_type,audience,status,uploaded_by,extracted_text,original_required"
    ).eq("id",doc_id).maybe_single().execute()
    doc = result.data
    if not doc or (doc.get("audience")=="admin" and actor_role not in {"Super Admin","Barangay Captain"}):
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


@router.get("/ingest/authorize")
async def authorize_knowledge_import(authorization: Optional[str] = Header(default=None)):
    """Verify document-manager permission before an offline importer writes drafts."""
    from core.config import settings
    from urllib.parse import urlparse
    user=await require_user(authorization)
    require_document_manager(user["id"])
    host=urlparse(settings.SUPABASE_URL).hostname
    if not host:
        raise HTTPException(status_code=503,detail="Knowledge import target not configured.")
    return {"actor_id":user["id"],"project_ref":host.split(".")[0]}

class OriginalJobRequest(BaseModel):
    doc_id: UUID
    original_sha256: str = Field(...,pattern=r"^[a-f0-9]{64}$")
    reviewed: bool = False
    filename: Optional[str] = Field(default=None,min_length=1,max_length=180)

@router.post("/ingest/original/queue",status_code=202)
async def queue_original(request: OriginalJobRequest, authorization: Optional[str] = Header(default=None)):
    user=await require_user(authorization)
    role=require_document_manager(user["id"])
    db=get_supabase_client()
    doc=knowledge_document(db,str(request.doc_id),role)
    if doc.get("status")!="draft" or str(doc.get("uploaded_by"))!=user["id"] or not doc.get("original_required"):
        raise HTTPException(status_code=409,detail="Original draft not permitted.")
    reviewed=False
    if request.reviewed:
        try:
            require_document_manager(user["id"],"approve")
            reviewed=True
        except HTTPException as error:
            if error.status_code!=403: raise
    try:
        if request.filename is not None:
            from asyncio import to_thread
            from services.ingestion.upload import finalize_upload
            state=await to_thread(finalize_upload,db,doc,user["id"],request.original_sha256,request.filename,reviewed)
        else:
            state=db.rpc("enqueue_knowledge_original",{"p_doc_id":str(request.doc_id),"p_actor":user["id"],"p_sha256":request.original_sha256,"p_reviewed":reviewed}).execute().data
        if state not in {"queued","processing","indexing","review_required","active","failed"}:
            raise RuntimeError("Unexpected job state")
        return {"status":state,"review_recorded":reviewed}
    except Exception:
        logger.warning("Original queue request failed")
        raise HTTPException(status_code=409,detail="Could not queue original. Verify storage and draft state.")

@router.post("/ingest")
async def ingest_document(request: IngestRequest, authorization: Optional[str] = Header(default=None)):
    """Store an authorized immutable draft and start bounded indexing."""
    user = await require_user(authorization)
    actor_role = require_document_manager(user["id"])
    try:
        doc_id = str(UUID(request.doc_id))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid document ID")
    claimed_hash = (request.metadata or {}).get("original_sha256")
    if len(request.text) > 150000 or (not request.text.strip() and not claimed_hash):
        raise HTTPException(status_code=400, detail="Provide readable text or a checksum-verified original file.")
    if claimed_hash is not None:
        import re
        if not isinstance(claimed_hash, str) or not re.fullmatch(r"[a-f0-9]{64}", claimed_hash):
            raise HTTPException(status_code=400, detail="Invalid original checksum.")
    try:
        db = get_supabase_client()
        doc = knowledge_document(db,doc_id,actor_role)
        if doc.get("status") != "draft":
            raise HTTPException(status_code=409, detail="Only private drafts may be indexed.")
        if str(doc.get("uploaded_by")) != user["id"]:
            require_document_manager(user["id"],"edit")
        import asyncio
        try:
            extraction = await asyncio.to_thread(canonical_result_for_draft,db,doc,request.text,claimed_hash)
            canonical=extraction["text"]
        except ValueError as error:
            raise HTTPException(status_code=422,detail="Original file validation or extraction failed; review required.") from error
        if doc.get("extracted_text") is not None and doc["extracted_text"] != canonical:
            raise HTTPException(status_code=409, detail="Create a new revision to edit indexed text.")
        chunk_count = await rag_service.ingest_document(doc_id=doc_id,text=canonical,metadata=extraction)
        return {"status":"stored","chunks_created":chunk_count}
    except HTTPException:
        raise
    except Exception:
        logger.exception("Knowledge draft ingestion failed")
        raise HTTPException(status_code=503, detail="Knowledge indexing temporarily unavailable.")


@router.post("/ingest/{doc_id}/retry")
async def retry_knowledge_index(doc_id: UUID, authorization: Optional[str] = Header(default=None)):
    """Retry failed or incomplete vectors without changing document visibility."""
    user = await require_user(authorization)
    actor_role = require_document_manager(user["id"],"edit")
    db = get_supabase_client()
    knowledge_document(db,str(doc_id),actor_role)
    try:
        import asyncio
        from services.ai.embeddings import embedding_manager
        from services.ai.embeddings.queue import EmbeddingQueue
        def index():
            queue = EmbeddingQueue(embedding_manager)
            provider = queue._provider()
            queue.enqueue_document(str(doc_id),retry_failed=True)
            queue.process_queue(document_id=str(doc_id),max_batches=20)
            status_rows = db.rpc("knowledge_index_status", {"p_doc_ids": [str(doc_id)]}).execute().data or []
            status = status_rows[0] if status_rows else {}
            err_rows = db.table("ingestion_jobs").select("error_type,status").eq("document_id", str(doc_id)).neq("status", "COMPLETED").limit(5).execute().data or []
            last_error = next((r.get("error_type") for r in err_rows if r.get("error_type")), None)
            return {
                "status": "indexed" if status.get("total_chunks") and status.get("indexed_chunks") == status.get("total_chunks") and not status.get("failed_jobs") and not status.get("pending_jobs") else "batch_attempted",
                "provider": provider.name,
                "total_chunks": status.get("total_chunks", 0),
                "indexed_chunks": status.get("indexed_chunks", 0),
                "pending_jobs": status.get("pending_jobs", 0),
                "failed_jobs": status.get("failed_jobs", 0),
                "approved_chunks": status.get("approved_chunks", 0),
                "last_error": last_error,
            }
        return await asyncio.to_thread(index)
    except ValueError:
        raise HTTPException(status_code=409,detail="Document has no stored text or a supported embedding provider.")
    except Exception:
        logger.exception("Knowledge indexing retry failed")
        raise HTTPException(status_code=503,detail="Knowledge indexing temporarily unavailable.")


@router.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest, authorization: Optional[str] = Header(default=None)):
    """
    Full RAG pipeline: Guard â†’ Retrieve â†’ LLM â†’ Guard output.
    Audit logging is completed before the response is returned so every
    successful AI response has a durable audit attempt.
    """
    try:
        user = await require_user(authorization)
        user_id = user["id"]
        safety = urgent_safety_reply(request.query, request.language)
        if safety:
            return ChatResponse(answer=safety, citations=[], context_used=False, flagged=False, latency_ms=0, audit_recorded=False, model_used="local-safety/no-llm")
        await enforce_chat_quota(user_id)
        session_id = None
        if user_id and request.session_id:
            try:
                session_id = str(UUID(request.session_id))
            except ValueError:
                raise HTTPException(status_code=400, detail="Invalid session id")
            db = get_supabase_client()
            existing = db.table("ai_sessions").select("id,user_id").eq("id", session_id).limit(1).execute()
            rows = existing.data or []
            if rows and rows[0].get("user_id") != user_id:
                raise HTTPException(status_code=404, detail="Session not found")
            if not rows:
                db.table("ai_sessions").insert({"id": session_id, "user_id": user_id, "title": "Resident chat"}).execute()

        usage_token = begin_usage_tracking()
        try:
            result = await rag_service.generate_response(
                query=request.query,
                session_id=session_id,
                user_id=user_id,
                language=request.language,
            )
        finally:
            usage = finish_usage_tracking(usage_token)

        # Include query classification, tool-planning, and generation calls,
        # not just the final answer. Do not report zero if a provider omitted usage.
        model_used = format_model_label(usage)
        audit_recorded = await audit_service.log(
            query_text=request.query,
            response_text=result["answer"],
            retrieved_chunk_ids=result["chunk_ids"],
            model_used=model_used,
            latency_ms=result["latency_ms"],
            user_id=user_id,
            session_id=session_id,
            tokens_prompt=usage.prompt_tokens if usage.tokens_known else None,
            tokens_completion=usage.completion_tokens if usage.tokens_known else None,
            flagged=result["flagged"],
            flag_reason=result.get("flag_reason"),
        )

        return ChatResponse(
            answer=result["answer"],
            citations=result["citations"],
            context_used=result["context_used"],
            flagged=result["flagged"],
            latency_ms=result["latency_ms"],
            form_type=result.get("form_type"),
            form_schema=result.get("form_schema"),
            audit_recorded=bool(audit_recorded),
            model_used=model_used,
        )
    except Exception as e:
        if isinstance(e, HTTPException):
            raise
        logger.error("Grounded chat failed: %s", type(e).__name__)
        raise HTTPException(status_code=503, detail="Grounded chat temporarily unavailable.") from e


@router.delete("/memory/{session_id}")
async def clear_session_memory(session_id: str, authorization: Optional[str] = Header(default=None)):
    """Clear session memory â€” call on user logout."""
    from services.memory.memory_service import memory_service
    user = await require_user(authorization)
    try:
        session_id = str(UUID(session_id))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid session id")
    session = get_supabase_client().table("ai_sessions").select("id").eq("id", session_id).eq("user_id", user["id"]).maybe_single().execute()
    if not session.data:
        raise HTTPException(status_code=404, detail="Session not found")
    memory_service.clear_session(session_id)
    return {"status": "cleared", "session_id": session_id}

@router.get("/health/ai")
async def ai_health_check():
    """Returns the circuit breaker, Gemini quota guard, and cache telemetry of all AI providers."""
    from services.ai.rate_limiter import gemini_quota_guard
    if hasattr(rag_service, 'provider_manager'):
        return {**rag_service.provider_manager.get_health(), "quota_guard": gemini_quota_guard.stats()}
    return {"status": "unknown", "message": "AIProviderManager not initialized", "quota_guard": gemini_quota_guard.stats()}

