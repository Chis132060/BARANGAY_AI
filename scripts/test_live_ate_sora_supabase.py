#!/usr/bin/env python3
"""Live end-to-end test of Ate Sora (REAL HybridRetriever + REAL rag_service.generate_response)
against the live 131-document Supabase database (pedevaqxrudflvostpja.supabase.co).
Read-only queries only; writes nothing to Supabase.
"""
import asyncio
import json
import sys
import time
from pathlib import Path

ROOT = Path(r"c:\Users\donne\Downloads\BARANGAY_AI")
sys.path.insert(0, str(ROOT / "apps" / "api"))

from dotenv import load_dotenv
load_dotenv(ROOT / ".env")

from services.orchestrator import rag_service
from services.ai.retrieval.hybrid_search import hybrid_retriever

LIVE_CASES = [
    ("LIVE-01", "Ano ang mga benepisyo ng Solo Parent sa ilalim ng RA 11861?", "tgl", ["11861", "solo parent"]),
    ("LIVE-02", "Ano ang benefits ng senior citizen sa ilalim ng RA 9994?", "tgl", ["9994", "senior"]),
    ("LIVE-03", "Saan ako puwedeng humingi ng DSWD AICS medical o food assistance?", "tgl", ["aics", "dswd"]),
    ("LIVE-04", "Ano ang pagkakaiba ng theft at robbery sa Revised Penal Code?", "tgl", ["3815", "293", "308", "robbery", "theft"]),
    ("LIVE-05", "Ano ang gagawin kapag may kaso ng VAWC sa barangay?", "tgl", ["9262", "vawc", "protection"]),
    ("LIVE-06", "What does RA 9514 Revised Fire Code of the Philippines cover?", "en", ["9514", "fire", "public safety"]),
    ("LIVE-07", "What does RA 10175 Cybercrime Prevention Act prohibit?", "en", ["10175", "cybercrime", "computer", "illegal access"]),
    ("LIVE-08", "What is the cash payout under Butuan City Ordinance No. 99999-2030 for free motorcycles?", "en", ["unavailable", "not available", "walang", "hindi", "no verified", "cannot", "does not", "do not contain", "don't have enough", "not found"]),
]


async def main():
    out = []
    for cid, q, lang, terms in LIVE_CASES:
        t0 = time.perf_counter()
        # First verify hybrid retrieval directly against live Supabase pgvector + FTS
        chunks = await hybrid_retriever.retrieve(q, top_k=5)
        resp = await rag_service.generate_response(query=q, language=lang)
        ms = round((time.perf_counter() - t0) * 1000, 1)
        ans = resp.get("answer") or ""
        cits = resp.get("citations") or []
        ans_low = ans.lower()
        ok = any(t in ans_low for t in terms)
        if cid != "LIVE-08":
            ok = ok and len(chunks) > 0
        rec = {
            "test_id": cid,
            "question": q,
            "retrieved_count": len(chunks),
            "retrieved_titles": list(dict.fromkeys(c.get("document_title") for c in chunks[:5])),
            "context_used": resp.get("context_used"),
            "citations": cits,
            "flagged": resp.get("flagged"),
            "latency_ms": ms,
            "passed": ok,
            "answer_preview": ans[:320],
        }
        out.append(rec)
        print(f"  {cid}: {'PASS' if ok else 'FAIL'} ({ms:.0f}ms) | hits={len(chunks)} | cits={len(cits)} | {q[:55]}", flush=True)
        print(f"       ans: {ans[:160].replace(chr(10), ' ')}", flush=True)

    passed = sum(1 for r in out if r["passed"])
    summary = {"live_supabase_tests": len(out), "passed": passed, "failed": len(out) - passed, "results": out}
    p = ROOT / "scratch" / "local-knowledge-corpus" / "reports" / "live-supabase-ate-sora-test.json"
    p.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"\nLIVE SUPABASE ATE SORA RESULT: {passed}/{len(out)} PASSED")


if __name__ == "__main__":
    asyncio.run(main())
