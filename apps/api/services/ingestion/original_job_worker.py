"""Durable original-document processing, using the existing backend worker.

Only verified bytes are extracted. The DB lease is checked on every state update.
Approval permission is rechecked and OCR/advanced extraction warnings are
never silently treated as a legal-content review.
"""
import asyncio
import logging
import re
from datetime import datetime,timedelta,timezone
from urllib.parse import urlparse

logger=logging.getLogger(__name__)

def official_url(value):
    try:
        url=urlparse(value or "")
        return url.scheme=="https" and bool(url.hostname) and url.hostname.endswith(".gov.ph") and not url.username and not url.password and url.port in (None,443)
    except ValueError:
        return False

def categorize(title, text):
    rules = (
        ("local",r"butuan|barangay ordinance"),
        ("family",r"solo parent|domestic violence|child protection|vawc"),
        ("rights",r"senior citizen|disability|pwd"),
        ("health",r"health|sanitation|kalusugan|vaccination|medical"),
        ("environment",r"recycling|disaster|waste|flood|garbage"),
        ("business",r"business|employment|livelihood|jobseeker|labor"),
        ("welfare",r"dswd|aics|4ps|social welfare|assistance|ayuda|scholarship"),
        ("governance",r"governance|clearance|certificate|charter|barangay"),
        ("legal",r"criminal|civil code|penal code|theft|privacy|republic act"),
    )
    for part in (title or "",(text or "")[:3000]):
        for category,pattern in rules:
            if re.search(r"\b(?:"+pattern+r")\b",part,re.I):
                return category
    return "other"

def ready(index):
    return bool(index.get("total_chunks")) and index.get("indexed_chunks")==index.get("total_chunks") and not index.get("pending_jobs") and not index.get("failed_jobs")

def valid_reviewed_source(value):
    source=(value or "").strip()
    if not source or len(source)>1000:
        return False
    parsed=urlparse(source)
    if parsed.scheme or "://" in source:
        return parsed.scheme=="https" and bool(parsed.hostname) and not parsed.username and not parsed.password
    return True

def can_auto_publish(job,doc,evidence,provenance,approve):
    reviewer=job.get("reviewed_by")
    source=doc.get("source_reference")
    if not reviewer or job.get("reviewed_source")!=source or not valid_reviewed_source(source) or doc.get("audience")!="public" or doc.get("revision_of") or doc.get("status")!="draft":
        return False
    if evidence.get("original_sha256")!=job.get("original_sha256"):
        return False
    # Full legal documents need not match a short catalog summary. If the
    # extractor flags fidelity review, require explicitly reviewed text hash.
    if evidence.get("warnings"):
        if not provenance or provenance.get("reviewed_text_sha256")!=evidence.get("text_sha256") or provenance.get("original_sha256")!=job.get("original_sha256") or provenance.get("source_url")!=source:
            return False
    return bool(approve(reviewer))

def finish(db,job,state,code=None,fail=False):
    failures=min(8,job["failures"]+1) if fail else 0
    if failures>=8:
        state="failed"
    delay=min(900,15*2**failures) if fail else 30
    db.table("knowledge_processing_jobs").update({
        "state":state,"failures":failures,"error_code":code,"lease_token":None,"lease_until":None,
        "available_at":(datetime.now(timezone.utc)+timedelta(seconds=delay)).isoformat(),
        "updated_at":datetime.now(timezone.utc).isoformat()
    }).eq("doc_id",job["doc_id"]).eq("lease_token",job["lease_token"]).eq("state","processing").execute()

def single(db,table,doc_id,fields):
    result=db.table(table).select(fields).eq("doc_id" if table!="knowledge_docs" else "id",doc_id).maybe_single().execute()
    return result.data if result else None

def process_original_job():
    from services.supabase_service import get_supabase_client
    from services.ingestion.original_extractor import canonical_result_for_draft
    from services.ingestion.draft_ingestion import ingest_document
    from services.ai.embeddings import embedding_manager
    from services.ai.embeddings.queue import EmbeddingQueue
    from core.auth import require_document_manager
    from fastapi import HTTPException
    db=get_supabase_client()
    jobs=db.rpc("claim_knowledge_original",{}).execute().data or []
    if not jobs:
        return
    job=jobs[0]
    doc_id=job["doc_id"]
    def approved(reviewer):
        try:
            require_document_manager(reviewer,"approve")
            return True
        except HTTPException as error:
            if error.status_code==403: return False
            raise
    try:
        doc=single(db,"knowledge_docs",doc_id,"id,title,description,category,status,audience,source_type,source_reference,revision_of,uploaded_by,extracted_text,original_required")
        if not doc:
            finish(db,job,"failed","DOCUMENT_MISSING")
            return
        if doc["status"]=="active":
            finish(db,job,"active")
            return
        if doc["status"]!="draft" or str(doc["uploaded_by"])!=str(job["requested_by"]):
            finish(db,job,"review_required","DRAFT_CHANGED")
            return
        # Revocation of the uploader's permission stops pending processing.
        try:
            require_document_manager(job["requested_by"],"create")
        except HTTPException as error:
            if error.status_code!=403: raise
            finish(db,job,"review_required","UPLOADER_PERMISSION_REVOKED")
            return
        evidence=single(db,"knowledge_extraction_evidence",doc_id,"original_sha256,text_sha256,warnings")
        if not evidence:
            extracted=canonical_result_for_draft(db,doc,"",job["original_sha256"])
            doc["extracted_text"]=extracted["text"]
            asyncio.run(ingest_document(db,doc_id,extracted["text"],metadata=extracted))
            evidence=single(db,"knowledge_extraction_evidence",doc_id,"original_sha256,text_sha256,warnings")
        if not evidence or evidence["original_sha256"]!=job["original_sha256"]:
            raise ValueError("Extraction evidence missing or changed")
        if not doc.get("description") and doc.get("extracted_text"):
            from services.ingestion.draft_ingestion import build_stored_summary
            summary=build_stored_summary(doc.get("extracted_text"))
            if summary:
                db.table("knowledge_docs").update({"description":summary}).eq("id",doc_id).eq("status","draft").is_("description","null").execute()
        if not doc.get("category"):
            category=categorize(doc.get("title"),doc.get("extracted_text"))
            db.table("knowledge_docs").update({"category":category}).eq("id",doc_id).eq("status","draft").is_("category","null").execute()
        # Idempotent queue repair if a previous process stopped before enqueue.
        queue=EmbeddingQueue(embedding_manager)
        queue.enqueue_document(doc_id)
        index_rows=db.rpc("knowledge_index_status",{"p_doc_ids":[doc_id]}).execute().data or []
        index=index_rows[0] if index_rows else {}
        if index.get("failed_jobs"):
            finish(db,job,"failed","EMBEDDING_JOB_FAILED")
            return
        if not ready(index):
            finish(db,job,"indexing")
            return
        provenance=single(db,"knowledge_document_provenance",doc_id,"reviewed_text_sha256,original_sha256,source_url")
        if not can_auto_publish(job,doc,evidence,provenance,approved):
            finish(db,job,"review_required","SOURCE_OR_EXTRACTION_REVIEW_REQUIRED")
            return
        # Keep the existing transactional indexing and revision gate. Do not
        # write status directly, and do not trust text sent by the browser.
        db.rpc("set_knowledge_publication",{"p_doc_id":doc_id,"p_status":"active","p_lease":job["lease_token"]}).execute()
    except Exception as error:
        logger.warning("Original processing cycle failed (%s)",type(error).__name__)
        finish(db,job,"queued","EXTRACTION_OR_INDEXING_FAILED",fail=True)
