"""Verify the uploaded object independently before recording it and its job."""
import hashlib
import re

MIME = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain",
    "md": "text/markdown",
    "html": "text/html",
}

def finalize_upload(db, doc, actor, digest, filename, reviewed):
    kind = doc["source_type"]
    if (kind not in MIME or not 1 <= len(filename) <= 180
            or not filename.lower().endswith("." + kind)
            or re.search(r"[\\/\x00-\x1f\x7f]", filename)):
        raise ValueError("Invalid original filename")
    path = str(doc["id"]) + "/original." + kind
    data = db.storage.from_("knowledge-originals").download(path)
    if not 0 < len(data) <= 10*1024*1024 or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Stored original checksum or size mismatch")
    return db.rpc("finalize_knowledge_upload", {
        "p_doc_id":str(doc["id"]), "p_actor":actor, "p_sha256":digest,
        "p_size":len(data), "p_filename":filename, "p_mime":MIME[kind],
        "p_reviewed":reviewed,
    }).execute().data
