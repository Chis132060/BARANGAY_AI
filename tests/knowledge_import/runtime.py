"""Exercise local Supabase Auth, private Storage, queue, pgvector and hybrid retrieval."""
import asyncio
import json
import runpy
import hashlib
import io
import os
import secrets
import time
import uuid
from unittest.mock import patch

if os.environ.get("SUPABASE_URL") != "http://127.0.0.1:54321" or os.environ.get("EMBEDDING_PROVIDER_PRIMARY") != "local":
    raise RuntimeError("Requires isolated local fixture")
from docx import Document
from reportlab.pdfgen import canvas
from supabase import create_client
from fastapi import HTTPException
from core.auth import require_user, require_document_manager
from services.supabase_service import get_supabase_client
from services.ingestion.upload import finalize_upload, MIME
from services.ingestion.embedding_worker import process_pending
from services.ingestion.claim_evidence import citation_label, check_document_claims
from services.ai.embeddings import embedding_manager
from services.ai.retrieval.hybrid_search import hybrid_retriever

db = get_supabase_client()

def session(role):
    credentials = {"email":f"fixture{role}@example.com","password":secrets.token_urlsafe(24)}
    db.auth.admin.create_user({**credentials,"email_confirm":True})
    client = create_client(os.environ["SUPABASE_URL"],os.environ["SUPABASE_ANON_KEY"])
    auth = client.auth.sign_in_with_password(credentials)
    user = asyncio.run(require_user("Bearer "+auth.session.access_token))
    db.table("users").insert({"id":user["id"],"role_id":role}).execute()
    return client,user["id"]

def original(kind, body):
    buf = io.BytesIO()
    if kind=="pdf":
        pdf=canvas.Canvas(buf)
        pdf.drawString(50,740,body)
        pdf.save()
    elif kind=="docx":
        doc=Document()
        doc.add_paragraph(body)
        doc.save(buf)
    else:
        return body.encode()
    return buf.getvalue()

def job(doc_id):
    return db.table("knowledge_processing_jobs").select("state,error_code").eq("doc_id",doc_id).single().execute().data

admin,actor=session(1)
resident,reader=session(2)
require_document_manager(actor,"approve")
try:
    require_document_manager(reader,"create")
except HTTPException as e:
    assert e.status_code==403
else:
    raise AssertionError("Resident upload permission leak")

cases=[
    ("txt","Section 1. Recycling collection is on Monday.","recycling collection"),
    ("md","Section 2. Vaccination appointments open on Friday.","vaccination appointments"),
    ("pdf","Section 7. Housing assistance provides 1500 pesos.","housing assistance"),
    ("docx","Section 8. Scholarship applicants must submit a transcript.","scholarship applicants"),
]
ids=[]
for i,(kind,body,term) in enumerate(cases):
    doc_id=str(uuid.uuid4())
    ids.append(doc_id)
    doc={"id":doc_id,"source_type":kind,"title":"Fixture "+term,"uploaded_by":actor,
         "source_reference":"https://example.gov.ph/fixture/"+kind,"original_required":True}
    db.table("knowledge_docs").insert(doc).execute()
    data=original(kind,body)
    path=doc_id+"/original."+kind
    digest=hashlib.sha256(data).hexdigest()
    bucket=db.storage.from_("knowledge-originals")
    token=bucket.create_signed_upload_url(path)["token"]
    admin.storage.from_("knowledge-originals").upload_to_signed_url(path,token,data,{"content-type":MIME[kind]})
    try:
        resident.storage.from_("knowledge-originals").download(path)
    except Exception as exc:
        assert str(getattr(exc,"status",None)) in ("400","403","404") or "not found" in str(exc).lower(),type(exc)
    else:
        raise AssertionError("Resident read a private original")
    try:
        finalize_upload(db,doc,actor,"0"*64,"sample."+kind,True)
    except ValueError:
        pass
    else:
        raise AssertionError("Invalid checksum accepted")
    for _ in range(2):
        assert finalize_upload(db,doc,actor,digest,"sample."+kind,True)=="queued"
    start=time.monotonic()
    if i==0:
        # Interrupt after claim and recover with a fresh worker cycle.
        assert db.rpc("claim_knowledge_original",{}).execute().data[0]["doc_id"]==doc_id
        db.table("knowledge_processing_jobs").update({"lease_until":"2000-01-01T00:00:00Z"}).eq("doc_id",doc_id).execute()
        with patch("services.ingestion.original_extractor.canonical_result_for_draft",side_effect=TimeoutError):
            process_pending()
        assert job(doc_id)["state"]=="queued",job(doc_id)
        db.table("knowledge_processing_jobs").update({"available_at":"2000-01-01T00:00:00Z"}).eq("doc_id",doc_id).execute()
        with patch.object(embedding_manager,"embed_for_space",side_effect=TimeoutError):
            process_pending()
        assert job(doc_id)["state"]=="indexing",job(doc_id)
        assert not asyncio.run(hybrid_retriever._keyword_search(term))
        db.table("knowledge_processing_jobs").update({"available_at":"2000-01-01T00:00:00Z"}).eq("doc_id",doc_id).execute()
    process_pending()
    assert job(doc_id)["state"]=="active",job(doc_id)
    index=db.rpc("knowledge_index_status",{"p_doc_ids":[doc_id]}).execute().data[0]
    assert index["total_chunks"]==index["indexed_chunks"]==index["approved_chunks"]==1 and not index["pending_jobs"] and not index["failed_jobs"],index
    assert db.table("ingestion_jobs").select("status").eq("document_id",doc_id).single().execute().data["status"]=="COMPLETED"
    category=db.table("knowledge_docs").select("category").eq("id",doc_id).single().execute().data["category"]
    assert category==["environment","health","welfare","welfare"][i],category
    print(kind,"indexed and activated",round(time.monotonic()-start,3),"seconds",flush=True)

# Load the production validator without initializing cloud provider SDKs.
validator = runpy.run_path("apps/api/services/ai/grounding/response_validator.py")["ResponseValidator"]()
answers = {
    "txt": ("Tuwing Lunes ang koleksyon.", "Tuwing Biyernes ang koleksyon."),
    "md": ("Appointments open on Friday.", "Appointments open on Tuesday."),
    "pdf": ("Ang ayuda kay 1500 pesos.", "Ang ayuda kay 9000 pesos."),
    "docx": ("Applicants must submit a transcript.", "Under Section 99, submit a transcript."),
}


def candidate(hit, statement, quote, source):
    data = dict(answer=statement, sources=[source], confidence=0.95,
                claims=[dict(statement=statement, quote=quote, source=source)])
    raw = json.dumps(data)
    return validator.validate_candidate(raw, json.loads(raw), [str(hit["id"])], [hit], False)


for doc_id,(kind,body,term) in zip(ids,cases):
    assert asyncio.run(hybrid_retriever._keyword_search(term))[0]["doc_id"]==doc_id
    assert asyncio.run(hybrid_retriever._vector_search(term))[0]["doc_id"]==doc_id
    hit=asyncio.run(hybrid_retriever.retrieve(term))[0]
    assert hit["doc_id"]==doc_id and body in hit["content"]
    citation=citation_label(hit)
    assert body.split(".")[0] in citation
    assert citation.endswith("/"+kind) and (kind!="pdf" or "p. 1" in citation)
    claim={"statement":body,"quote":body,"source":hit["id"]}
    assert check_document_claims({"claims":[claim],"answer":body,"sources":[hit["id"]]}, {hit["id"]:hit["content"]})
    good, bad = answers[kind]
    key = str(hit["id"])
    assert candidate(hit, good, body, key) == [citation]
    assert candidate(hit, bad, body, key) is None
    assert candidate(hit, good, body, "invented") is None
    assert candidate(hit, good, "Invented evidence.", key) is None
    print(kind, "scripted answer acceptance and rejection passed", flush=True)
    print(kind,"keyword, vector, hybrid top-1 and extractive evidence passed",citation,flush=True)
db.rpc("set_knowledge_publication",{"p_doc_id":ids[0],"p_status":"archived"}).execute()
assert all(r["doc_id"]!=ids[0] for r in asyncio.run(hybrid_retriever.retrieve(cases[0][2])))
print("Archived knowledge excluded. Local MiniLM 384 dimensions. No generative provider used.")
