#!/usr/bin/env python3
"""Authorized sync of the verified 131-document corpus (31 existing + 100 additional)
and their precomputed REAL 3072-dim Gemini embeddings from isolated SQLite into Supabase.

Preserves all 31 existing document UUIDs, existing approved chunks, and existing draft/review states.
Never deletes existing records. Checks knowledge_index_status after push.
"""
import hashlib
import json
import sqlite3
import struct
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

import httpx
from dotenv import dotenv_values

ROOT = Path(r"c:\Users\donne\Downloads\BARANGAY_AI")
env = dotenv_values(ROOT / ".env")
BASE = env["SUPABASE_URL"].rstrip("/")
KEY = env["SUPABASE_SERVICE_ROLE_KEY"]
HEADERS = {
    "apikey": KEY,
    "Authorization": f"Bearer {KEY}",
    "Content-Type": "application/json",
    "Prefer": "resolution=merge-duplicates,return=minimal",
}
DB_PATH = ROOT / "scratch" / "local-knowledge-corpus" / "isolated_knowledge.sqlite"
REVIEW_REQUIRED_IDS = {
    "7382f247-ab45-5089-9d4f-2ae6ab2aba1c",
    "2abcc93a-634c-551c-b37a-b7a6c4ea2e03",
    "078ada85-2dce-49ff-8a05-f8491d04e9be",
}


def unpack_vec(blob: bytes) -> List[float]:
    n = len(blob) // 4
    return list(struct.unpack(f"<{n}f", blob))


def req_retry(client_box: List[httpx.Client], method: str, url: str, **kwargs) -> httpx.Response:
    for attempt in range(4):
        try:
            return client_box[0].request(method, url, **kwargs)
        except (httpx.ReadError, httpx.RemoteProtocolError, httpx.ConnectError, httpx.ReadTimeout) as e:
            if attempt == 3:
                raise
            time.sleep(1.0 * (attempt + 1))
            try:
                client_box[0].close()
            except Exception:
                pass
            client_box[0] = httpx.Client(headers=HEADERS, timeout=60.0)


def main():
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    cbox = [httpx.Client(headers=HEADERS, timeout=60.0)]

    # Probe available columns/tables in live Supabase
    spec = req_retry(cbox, "GET", f"{BASE}/rest/v1/", headers={"Accept": "application/openapi+json"}).json()
    doc_cols = set(spec.get("definitions", {}).get("knowledge_docs", {}).get("properties", {}).keys())
    has_category = "category" in doc_cols
    has_orig_table = "/knowledge_original_files" in spec.get("paths", {})
    print(f"Target Supabase: {BASE} | has_category={has_category} | has_orig_table={has_orig_table}", flush=True)

    # Fetch live existing docs & chunks to preserve IDs & exact content_hash
    live_docs = req_retry(cbox, "GET", f"{BASE}/rest/v1/knowledge_docs", params={"select": "id,title,description,source_reference,file_url,source_type,status"}).json()
    live_doc_ids = {d["id"] for d in live_docs}
    live_chunks = req_retry(cbox, "GET", f"{BASE}/rest/v1/knowledge_chunks", params={"select": "id,doc_id,chunk_index,content,content_hash,publication_status"}).json()
    live_chunks_by_doc: Dict[str, List[dict]] = {}
    for ch in live_chunks:
        live_chunks_by_doc.setdefault(str(ch["doc_id"]), []).append(ch)
    print(f"Live before push: {len(live_docs)} docs, {len(live_chunks)} chunks", flush=True)

    # Load all local embeddings indexed by content_hash and chunk_id
    emb_by_chunk = {}
    emb_by_hash = {}
    for row in conn.execute("SELECT chunk_id, embedding_space_id, provider, model, dimension, content_hash, embedding FROM knowledge_embeddings_gemini").fetchall():
        entry = (row["embedding_space_id"], row["provider"], row["model"], row["dimension"], row["content_hash"], row["embedding"])
        emb_by_chunk[row["chunk_id"]] = entry
        emb_by_hash[row["content_hash"]] = entry

    # ── 1. Update 31 existing docs (backfill stored summary + source_reference, preserve IDs & chunks) ──
    print("1) Updating 31 existing records (summaries + real Gemini embeddings)...", flush=True)
    existing_rows = conn.execute("SELECT * FROM knowledge_docs WHERE corpus_group = 'existing_31'").fetchall()
    existing_updated = 0
    existing_embs_pushed = 0
    for d in existing_rows:
        did = d["id"]
        if did not in live_doc_ids:
            continue
        patch: Dict[str, Any] = {}
        if d["description"]:
            patch["description"] = d["description"][:2000]
        if d["source_reference"]:
            patch["source_reference"] = d["source_reference"][:1000]
        if has_category and d["category"]:
            patch["category"] = d["category"]
        if patch:
            r = req_retry(cbox, "PATCH", f"{BASE}/rest/v1/knowledge_docs", params={"id": f"eq.{did}"}, json=patch)
            if r.status_code not in (200, 204):
                print(f"  WARN patch doc {did}: {r.status_code} {r.text[:160]}", flush=True)
            else:
                existing_updated += 1

        # Push embeddings for EVERY live chunk of this existing doc!
        lchunks = live_chunks_by_doc.get(did, [])
        emb_payload = []
        for lc in lchunks:
            cid = lc["id"]
            chash = lc.get("content_hash") or hashlib.sha256(lc["content"].encode("utf-8")).hexdigest()
            found = emb_by_chunk.get(cid) or emb_by_hash.get(chash)
            if not found:
                sys.path.insert(0, str(ROOT / "apps" / "api"))
                from services.ai.embeddings.providers.gemini import GeminiEmbeddingProvider
                from services.ai.embeddings.interfaces import EmbeddingRequest
                gp = GeminiEmbeddingProvider()
                vec = gp.embed(EmbeddingRequest(texts=[f"{d['title']}\n\n{lc['content']}"])).embeddings[0]
                emb_payload.append({
                    "chunk_id": cid,
                    "embedding_space_id": "gemini-embedding-2-v1",
                    "provider": "gemini",
                    "model": "gemini-embedding-2",
                    "model_version": "v1",
                    "dimension": 3072,
                    "content_hash": chash,
                    "embedding": vec,
                })
                time.sleep(0.8)
            else:
                space_id, prov, model, dim, _, blob = found
                emb_payload.append({
                    "chunk_id": cid,
                    "embedding_space_id": space_id,
                    "provider": prov,
                    "model": model,
                    "model_version": "v1",
                    "dimension": dim,
                    "content_hash": chash,
                    "embedding": unpack_vec(blob),
                })
        if emb_payload:
            r = req_retry(cbox, "POST", f"{BASE}/rest/v1/knowledge_embeddings_gemini", params={"on_conflict": "chunk_id"}, json=emb_payload)
            if r.status_code not in (200, 201, 204):
                print(f"  ERR emb existing {did}: {r.status_code} {r.text[:200]}", flush=True)
            else:
                existing_embs_pushed += len(emb_payload)

    print(f"   Existing 31: summaries updated={existing_updated}, embeddings pushed={existing_embs_pushed}", flush=True)

    # ── 2. Upsert ALL 100 additional authoritative documents + chunks + real Gemini embeddings ──
    print("2) Pushing all 100 additional authoritative documents + chunks + real Gemini embeddings...", flush=True)
    add_docs = conn.execute("SELECT * FROM knowledge_docs WHERE corpus_group = 'additional_100' ORDER BY id").fetchall()
    add_ok = 0
    add_chunks_ok = 0
    add_embs_ok = 0

    for idx, d in enumerate(add_docs, 1):
        did = d["id"]
        stype = d["source_type"] or "txt"
        doc_rec: Dict[str, Any] = {
            "id": did,
            "title": d["title"][:180],
            "source_type": stype,
            "audience": d["audience"],
            "status": d["status"],
            "description": (d["description"] or "")[:2000] or None,
            "source_reference": (d["source_reference"] or "")[:1000] or None,
            "file_url": (d["file_url"] or "")[:1000] or None,
            "extracted_text": (d["extracted_text"] or "")[:145000] or None,
        }
        if has_category and d["category"]:
            doc_rec["category"] = d["category"]

        r = req_retry(cbox, "POST", f"{BASE}/rest/v1/knowledge_docs", params={"on_conflict": "id"}, json=doc_rec)
        if r.status_code not in (200, 201, 204) and stype == "html":
            doc_rec["source_type"] = "txt"
            r = req_retry(cbox, "POST", f"{BASE}/rest/v1/knowledge_docs", params={"on_conflict": "id"}, json=doc_rec)
        if r.status_code not in (200, 201, 204):
            print(f"  ERR doc {idx} {d['title'][:45]}: {r.status_code} {r.text[:220]}", flush=True)
            continue
        add_ok += 1

        # Push chunks for this doc
        dchunks = conn.execute("SELECT * FROM knowledge_chunks WHERE doc_id = ? ORDER BY chunk_index", (did,)).fetchall()
        chunk_payload = []
        for ch in dchunks:
            chunk_payload.append({
                "id": ch["id"],
                "doc_id": did,
                "chunk_index": ch["chunk_index"],
                "content": ch["content"],
                "content_hash": ch["content_hash"],
                "metadata": json.loads(ch["metadata"]),
                "source_type": ch["source_type"],
                "trust_level": ch["trust_level"],
                "audience": ch["audience"],
                "publication_status": ch["publication_status"],
            })
        if chunk_payload:
            rc = req_retry(cbox, "POST", f"{BASE}/rest/v1/knowledge_chunks", params={"on_conflict": "id"}, json=chunk_payload)
            if rc.status_code not in (200, 201, 204):
                print(f"  ERR chunks {did}: {rc.status_code} {rc.text[:220]}", flush=True)
                continue
            add_chunks_ok += len(chunk_payload)

            # Read back server-computed content_hash (from trigger refresh_knowledge_chunk_index) to guarantee 100% hash match!
            live_c = req_retry(cbox, "GET", f"{BASE}/rest/v1/knowledge_chunks", params={"select": "id,content_hash", "doc_id": f"eq.{did}"}).json()
            live_hash_map = {c["id"]: c["content_hash"] for c in live_c}

            emb_payload = []
            for ch in dchunks:
                found = emb_by_chunk.get(ch["id"])
                if not found:
                    continue
                space_id, prov, model, dim, _, blob = found
                emb_payload.append({
                    "chunk_id": ch["id"],
                    "embedding_space_id": space_id,
                    "provider": prov,
                    "model": model,
                    "model_version": "v1",
                    "dimension": dim,
                    "content_hash": live_hash_map.get(ch["id"], ch["content_hash"]),
                    "embedding": unpack_vec(blob),
                })
            if emb_payload:
                re_ = req_retry(cbox, "POST", f"{BASE}/rest/v1/knowledge_embeddings_gemini", params={"on_conflict": "chunk_id"}, json=emb_payload)
                if re_.status_code not in (200, 201, 204):
                    print(f"  ERR embs {did}: {re_.status_code} {re_.text[:220]}", flush=True)
                else:
                    add_embs_ok += len(emb_payload)

        if idx % 20 == 0 or idx == len(add_docs):
            print(f"   pushed {idx}/{len(add_docs)} docs | chunks={add_chunks_ok} | embs={add_embs_ok}", flush=True)

    # ── 3. Verify final live counts via knowledge_index_status RPC ──
    all_live = req_retry(cbox, "GET", f"{BASE}/rest/v1/knowledge_docs", params={"select": "id,status"}).json()
    all_ids = [d["id"] for d in all_live]
    idx_rows = []
    for i in range(0, len(all_ids), 50):
        rr = req_retry(cbox, "POST", f"{BASE}/rest/v1/rpc/knowledge_index_status", json={"p_doc_ids": all_ids[i : i + 50]})
        if rr.status_code == 200:
            idx_rows.extend(rr.json())
    fully_indexed = sum(1 for r in idx_rows if r["total_chunks"] > 0 and r["indexed_chunks"] == r["total_chunks"] and r["failed_jobs"] == 0 and r["pending_jobs"] == 0)
    review_req = sum(1 for r in idx_rows if r["approved_chunks"] < r["total_chunks"])
    total_chunks = sum(r["total_chunks"] for r in idx_rows)
    total_indexed_chunks = sum(r["indexed_chunks"] for r in idx_rows)

    result = {
        "supabase_url": BASE,
        "live_total_docs": len(all_live),
        "live_active_docs": sum(1 for d in all_live if d["status"] == "active"),
        "live_draft_docs": sum(1 for d in all_live if d["status"] == "draft"),
        "fully_indexed_docs": fully_indexed,
        "review_required_docs": review_req,
        "total_searchable_chunks": total_chunks,
        "total_indexed_chunks": total_indexed_chunks,
        "existing_31_updated": existing_updated,
        "existing_31_embs_pushed": existing_embs_pushed,
        "additional_100_pushed": add_ok,
        "additional_100_chunks_pushed": add_chunks_ok,
        "additional_100_embs_pushed": add_embs_ok,
    }
    print("\n=== LIVE SUPABASE VERIFICATION SUMMARY ===")
    print(json.dumps(result, indent=2))
    (ROOT / "scratch" / "local-knowledge-corpus" / "reports" / "supabase-sync-summary.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
