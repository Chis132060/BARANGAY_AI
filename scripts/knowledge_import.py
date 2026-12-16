#!/usr/bin/env python3
"""Validate complete, reviewed government sources; import drafts only on explicit approval."""
import argparse
import hashlib
import json
import os
import re
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, build_opener, HTTPRedirectHandler
from datetime import date
from uuid import UUID, uuid5, NAMESPACE_URL

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        raise ValueError("Import API redirects are not permitted.")

def api_json(url,token,body=None,timeout=90):
    req=Request(url,data=body,headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"},method="POST" if body is not None else "GET")
    with build_opener(NoRedirect()).open(req,timeout=timeout) as response:
        return json.load(response)

MAX_BYTES = 10 * 1024 * 1024
MAX_TEXT = 150000
CATEGORIES = {"local","family","welfare","rights","health","environment","business","legal","governance","other"}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def official_url(url):
    p = urlparse(url)
    return p.scheme == "https" and bool(p.hostname) and (p.hostname == "gov.ph" or p.hostname.endswith(".gov.ph")) and not p.username and not p.password and p.port in (None,443)

def norm(value):
    return " ".join(re.findall(r"[a-z0-9]+", value.lower()))

def act_number(value):
    match = re.search(r"\b(?:republic act|r\.?\s*a\.?)\s*(?:no\.?\s*)?(\d{3,6})\b", value, re.I)
    return match.group(1) if match and not re.search(r"\b(?:irr|implementing rules)\b", value, re.I) else None

def read_artifact(root, relative, expected):
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError("Missing or out-of-directory reviewed source artifact")
    if not 0 < path.stat().st_size <= MAX_BYTES:
        raise ValueError("Source file exceeds size limit or is empty")
    data = path.read_bytes()
    if sha(data) != expected:
        raise ValueError("Reviewed artifact SHA-256 mismatch")
    return data

def prepare(manifest, root):
    items = []
    numbers, urls, hashes, titles = set(), set(), set(), set()
    for row in manifest:
        for key in ("number","title","category","source_url","publication_date","legal_status_review","reviewed_by","reviewed_at","source_file","source_sha256","text_file","text_sha256","format","official_version","jurisdiction"):
            if not isinstance(row.get(key),str) or not row[key].strip():
                raise ValueError("Incomplete review metadata: " + key)
        if row.get("complete_verified") is not True or row.get("approved_for_import") is not True:
            raise ValueError("Source needs explicit completeness and legal review approval")
        if not official_url(row["source_url"]) or row["category"] not in CATEGORIES or row["format"] not in ("pdf","html"):
            raise ValueError("Unsupported source URL, category or format")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}",row["publication_date"]) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}",row["reviewed_at"]):
            raise ValueError("Provide ISO publication and review dates")
        date.fromisoformat(row["publication_date"]); date.fromisoformat(row["reviewed_at"])
        if any(len(row[k])>180 for k in ("number","reviewed_by","official_version","jurisdiction")) or len(row["legal_status_review"])>2000:
            raise ValueError("Provenance field exceeds permitted length")
        identity = norm(row["number"])+"|"+norm(row["official_version"])+"|"+norm(row["jurisdiction"])
        title = norm(row["title"])
        if len(row["title"]) > 180 or not identity or not title or len(row["source_url"])>1000:
            raise ValueError("Invalid document identity or title length")
        if identity in numbers or title in titles or row["source_url"] in urls or row["source_sha256"] in hashes:
            raise ValueError("Duplicate reviewed document")
        original = read_artifact(root,row["source_file"],row["source_sha256"])
        text = read_artifact(root,row["text_file"],row["text_sha256"]).decode("utf-8").strip()
        if not 0 < len(text) <= MAX_TEXT or "\x00" in text:
            raise ValueError("Text must be complete and readable within the ingestion limit; longer sources need a reviewed multipart plan")
        if row["format"] == "pdf":
            if not re.match(br"%PDF-(?:1\.[0-7]|2\.0)[\r\n]",original) or not re.search(br"%%EOF[\x00\t\n\f\r ]*$",original[-2048:]):
                raise ValueError("Invalid or incomplete original PDF")
        elif b"<html" not in original[:4096].lower() and b"<!doctype html" not in original[:4096].lower():
            raise ValueError("Expected original official HTML")
        doc_id = str(uuid5(NAMESPACE_URL,"barangay-ai:official:"+identity))
        items.append({"row":row,"id":doc_id,"original":original,"text":text})
        numbers.add(identity); titles.add(title); urls.add(row["source_url"]); hashes.add(row["source_sha256"])
    return items

def existing_duplicate(item, records):
    row = item["row"]
    target_act = act_number(row["number"])
    for record in records:
        if record.get("id") == item["id"]:
            continue
        if norm(record.get("title") or "") == norm(row["title"]) or row["source_url"] in (record.get("source_reference"),record.get("file_url")) or (target_act and act_number(record.get("title") or "") == target_act):
            return True
    return False

def load_existing(db):
    rows=[]; start=0
    while True:
        page=db.table("knowledge_docs").select("id,title,source_reference,file_url").order("id").range(start,start+499).execute().data or []
        rows.extend(page)
        if len(page)<500: return rows
        start+=500

def execute_import(items, confirm_target):
    from supabase import create_client
    url=os.environ["KNOWLEDGE_SUPABASE_URL"].rstrip("/")
    api=os.environ["KNOWLEDGE_API_URL"].rstrip("/")
    token=os.environ["KNOWLEDGE_MANAGER_TOKEN"]
    key=os.environ["KNOWLEDGE_SERVICE_ROLE_KEY"]
    project=urlparse(url).hostname
    if urlparse(url).scheme!="https" or not project or not project.endswith(".supabase.co") or project.split(".")[0]!=confirm_target:
        raise ValueError("Explicit Supabase target confirmation did not match")
    if urlparse(api).scheme!="https" or not urlparse(api).hostname:
        raise ValueError("HTTPS API endpoint required")
    db=create_client(url,key)
    actor=str(UUID(str(db.auth.get_user(token).user.id)))
    preflight=api_json(api+"/api/v1/ingest/authorize",token,timeout=15)
    if preflight.get("actor_id")!=actor or preflight.get("project_ref")!=confirm_target:
        raise ValueError("Import authorization or API project mismatch")
    from services.ingestion.original_extractor import extract_bounded
    for item in items:
        if extract_bounded(item["row"]["format"],item["original"])!=item["text"]:
            raise ValueError("Reviewed text differs from canonical extraction; regenerate and review before writing")
    records=load_existing(db)
    results=[]
    for item in items:
        row=item["row"]; doc_id=item["id"]
        if existing_duplicate(item,records):
            results.append({"number":row["number"],"status":"duplicate_existing"}); continue
        current=db.table("knowledge_docs").select("id,title,status,source_reference,uploaded_by,source_type,audience,extracted_text").eq("id",doc_id).maybe_single().execute()
        existing=current.data if current else None
        source_type=row["format"]
        if existing:
            if existing["title"]!=row["title"] or existing["source_reference"]!=row["source_url"] or existing["source_type"]!=source_type:
                raise ValueError("Conflicting deterministic document identity")
            if existing["status"]!="draft":
                results.append({"number":row["number"],"status":"already_present"}); continue
            if str(existing["uploaded_by"])!=actor or existing["audience"]!="public" or existing.get("extracted_text") not in (None,item["text"]):
                raise ValueError("Existing draft ownership, audience, or immutable text mismatch")
        else:
            description=f'{row["number"]} | {row["category"]} | {row["publication_date"]} | {row["legal_status_review"]}'
            if len(description)>2000: raise ValueError("Review description exceeds database limit")
            db.table("knowledge_docs").insert({"id":doc_id,"title":row["title"],"source_type":source_type,"audience":"public","status":"draft","uploaded_by":actor,"description":description,"source_reference":row["source_url"],"category":row["category"],"original_required":True}).execute()
        if row["format"] in {"pdf","html"}:
            bucket=db.storage.from_("knowledge-originals"); path=doc_id+"/original."+source_type
            mime="application/pdf" if source_type=="pdf" else "text/html"
            try:
                stored=bucket.download(path)
            except Exception:
                # Non-overwriting upload. A conflict or network error stops the batch.
                bucket.upload(path,item["original"],{"content-type":mime,"upsert":"false"})
                stored=bucket.download(path)
            if sha(stored)!=row["source_sha256"]: raise ValueError("Stored original PDF differs from reviewed source")
            metadata=db.table("knowledge_original_files").select("sha256,size_bytes,original_filename,mime_type").eq("doc_id",doc_id).maybe_single().execute()
            expected={"sha256":sha(stored),"size_bytes":len(stored),"original_filename":Path(row["source_file"]).name,"mime_type":mime}
            if metadata and metadata.data:
                if metadata.data!=expected: raise ValueError("Original PDF metadata mismatch")
            else:
                db.table("knowledge_original_files").insert({"doc_id":doc_id,**expected}).execute()
        provenance={"official_identity":norm(row["number"]),"official_version":norm(row["official_version"]),"jurisdiction":norm(row["jurisdiction"]),"source_url":row["source_url"],"publication_date":row["publication_date"],"legal_status_review":row["legal_status_review"],"reviewed_by":row["reviewed_by"],"reviewed_at":row["reviewed_at"],"reviewed_text_sha256":row["text_sha256"],"original_sha256":row["source_sha256"]}
        prior=db.table("knowledge_document_provenance").select(",".join(provenance)).eq("doc_id",doc_id).maybe_single().execute()
        if prior and prior.data:
            if prior.data!=provenance: raise ValueError("Existing provenance differs from review manifest")
        else:
            db.table("knowledge_document_provenance").insert({"doc_id":doc_id,**provenance}).execute()
        body=json.dumps({"doc_id":doc_id,"text":"","metadata":{"original_sha256":row["source_sha256"]}}).encode()
        result=api_json(api+"/api/v1/ingest",token,body)
        if not isinstance(result.get("chunks_created"),int) or result["chunks_created"]<1:
            raise RuntimeError("No confirmed indexed chunks")
        check=db.table("knowledge_docs").select("status,extracted_text").eq("id",doc_id).single().execute().data
        if check["status"]!="draft" or check["extracted_text"]!=item["text"]:
            raise RuntimeError("Stored draft verification failed")
        # This is text/chunk verification, not embedding completion or publication.
        evidence={"number":row["number"],"id":doc_id,"status":"draft_text_stored","chunks_created":result["chunks_created"]}
        results.append(evidence); print(json.dumps(evidence),flush=True)
        records.append({"id":doc_id,"title":row["title"],"source_reference":row["source_url"]})
    return results

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("--execute",action="store_true",help="Write reviewed drafts only, after explicit release approval")
    parser.add_argument("--confirm-target",help="Exact approved Supabase project ref")
    parser.add_argument("--minimum",type=int,default=100,help="Required reviewed batch count (default 100)")
    args=parser.parse_args()
    items=prepare(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.parent)
    if args.minimum<1 or len(items)<args.minimum: parser.error("Insufficient reviewed complete documents")
    print(json.dumps({"validated":len(items),"mode":"execute" if args.execute else "dry-run","imported":0}),flush=True)
    if args.execute:
        if not args.confirm_target: parser.error("--execute requires --confirm-target")
        results=execute_import(items,args.confirm_target)
        print(json.dumps({"draft_text_stored":sum(r["status"]=="draft_text_stored" for r in results),"results":results}))
    return 0

if __name__=="__main__":
    raise SystemExit(main())
