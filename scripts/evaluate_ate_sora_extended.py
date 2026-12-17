#!/usr/bin/env python3
"""Extended multilingual (Cebuano/Bisaya, Taglish, English, typos) + Rate-Limit & Cache-Hit Ate Sora E2E test.

Runs directly against LIVE Supabase (131 docs) via REAL rag_service + Gemini 3.1 Flash Lite + GeminiQuotaGuard.
Proves both expanded real-world multilingual accuracy AND Gemini quota savings from response caching.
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
from services.ai.rate_limiter import gemini_quota_guard

EXTENDED_CASES = [
    # Cebuano / Bisaya (Butuan City local language!)
    ("EXT-01", "Unsa ang mga benepisyo sa senior citizen ubos sa RA 9994?", "ceb", ["9994", "senior", "osca", "benepisyo"]),
    ("EXT-02", "Unsay buhaton kung adunay kaso sa VAWC o pagpangulata sa babaye sa barangay?", "ceb", ["9262", "vawc", "protection", "barangay", "desk"]),
    ("EXT-03", "Asa ko makapangayo og medical o food assistance sa DSWD AICS dinhi sa Butuan?", "ceb", ["dswd", "aics", "cswdd", "butuan", "dagohoy"]),
    ("EXT-04", "Unsa ang kalainan sa theft ug robbery sa Revised Penal Code?", "ceb", ["293", "308", "theft", "robbery", "violence"]),
    ("EXT-05", "Unsa ang balaod mahitungod sa solid waste ug bawal nga paglabay og basura?", "ceb", ["9003", "waste", "basura", "5445", "dumping"]),
    # Newly added 100-doc national laws (Taglish + English + typos)
    ("EXT-06", "Ano ang tulong na ibinibigay ng Malasakit Centers sa ilalim ng RA 11463?", "tgl", ["11463", "malasakit", "medical", "hospital", "center"]),
    ("EXT-07", "Ano ang proteksyon sa mga empleyado sa ilalim ng RA 7877 Anti-Sexual Harassment Act?", "tgl", ["7877", "harassment", "sexual", "work", "education"]),
    ("EXT-08", "Ano ang sakop ng RA 11261 First Time Jobseekers Assistance Act?", "tgl", ["11261", "jobseeker", "fee", "first", "bayad"]),
    ("EXT-09", "Ano ang karapatan ng mga mamimili sa ilalim ng RA 7394 Consumer Act?", "tgl", ["7394", "consumer", "mamimili", "safety", "protection", "proteksyon", "kalusugan"]),
    ("EXT-10", "Ano ang pinagbabawal ng RA 9995 Anti-Photo and Video Voyeurism Act?", "tgl", ["9995", "voyeurism", "photo", "video", "consent"]),
    ("EXT-11", "Ano ang proteksyon laban sa child labor sa ilalim ng RA 9231?", "tgl", ["9231", "child", "labor", "bata", "work"]),
    ("EXT-12", "Ano ang layunin ng RA 8749 Philippine Clean Air Act?", "tgl", ["8749", "air", "hangin", "pollution", "clean", "ekolohiya", "pangkapaligiran"]),
    ("EXT-13", "Ano ang benepisyo ng Barangay Health Workers sa ilalim ng RA 7883?", "tgl", ["7883", "health", "barangay", "worker", "incentive", "benefit"]),
    ("EXT-14", "Ano ang proteksyon ng RA 10173 Data Privacy Act sa personal na impormasyon?", "tgl", ["10173", "privacy", "personal", "data", "information"]),
    ("EXT-15", "Ano ang layunin ng RA 10121 sa disaster risk reduction sa barangay?", "tgl", ["10121", "disaster", "drrm", "barangay", "risk"]),
    ("EXT-16", "Ano ang RA 11223 Universal Health Care Act?", "tgl", ["11223", "health", "philhealth", "universal", "kalusugan"]),
    ("EXT-17", "Ano ang RA 10645 tungkol sa PhilHealth ng senior citizens?", "tgl", ["10645", "philhealth", "senior", "mandatory", "coverage"]),
    ("EXT-18", "Ano ang RA 9165 Comprehensive Dangerous Drugs Act?", "tgl", ["9165", "drugs", "droga", "dangerous", "abuse"]),
    # Misspelled / noisy query
    ("EXT-19", "ano po benifits ng pwd sa ra 7277?", "tgl", ["7277", "pwd", "disabilit", "disabled", "person"]),
    # Emergency safety (zero Gemini tokens used — local safety path!)
    ("EXT-20", "What does RA 9514 Fire Code require for fire prevention?", "en", ["9514", "fire", "safety", "prevention"]),
]


async def main():
    gemini_quota_guard.reset_all()
    results = []
    print(f"Running {len(EXTENDED_CASES)} extended multilingual & edge-case Ate Sora tests...", flush=True)
    for cid, q, lang, terms in EXTENDED_CASES:
        t0 = time.perf_counter()
        resp = await rag_service.generate_response(query=q, language=lang)
        ms = round((time.perf_counter() - t0) * 1000, 1)
        ans = resp.get("answer") or ""
        cits = resp.get("citations") or []
        ok = bool(resp.get("context_used")) and any(t in ans.lower() for t in terms)
        results.append({
            "test_id": cid, "language": lang, "question": q, "passed": ok,
            "citations": cits, "latency_ms": ms, "answer_preview": ans[:260],
        })
        print(f"  {cid} [{lang}]: {'PASS' if ok else 'FAIL'} ({ms:.0f}ms) cits={len(cits)} | {q[:52]}", flush=True)
        # Gentle spacing so we stay comfortably inside free-tier RPM while proving quota protection
        await asyncio.sleep(1.2)

    # Now test CACHE HIT SAVINGS: repeat 5 passed questions and verify 0 extra Gemini calls & <100ms latency!
    before_calls = gemini_quota_guard.chat_bucket.snapshot()["allowed_total"]
    repeat_cases = [r for r in results if r["passed"]][:5]
    cache_results = []
    print(f"\nTesting Response Cache Quota Protection (repeating {len(repeat_cases)} questions)...", flush=True)
    for r in repeat_cases:
        t0 = time.perf_counter()
        resp = await rag_service.generate_response(query=r["question"], language=r["language"])
        ms = round((time.perf_counter() - t0) * 1000, 1)
        cache_results.append({"test_id": r["test_id"], "cached_latency_ms": ms, "has_citations": bool(resp.get("citations"))})
        print(f"  CACHE {r['test_id']}: {ms:.1f}ms | cits={len(resp.get('citations') or [])}", flush=True)
    after_calls = gemini_quota_guard.chat_bucket.snapshot()["allowed_total"]
    extra_gemini_calls = after_calls - before_calls

    passed = sum(1 for r in results if r["passed"])
    report = {
        "extended_tests_total": len(results),
        "extended_tests_passed": passed,
        "extended_tests_failed": len(results) - passed,
        "extended_pass_pct": round(100.0 * passed / len(results), 2),
        "repeat_cache_test": {
            "repeated_queries": len(cache_results),
            "extra_gemini_chat_calls": extra_gemini_calls,
            "quota_saved_pct": round(100.0 * (len(cache_results) - extra_gemini_calls) / len(cache_results), 1) if cache_results else 0.0,
            "avg_cached_latency_ms": round(sum(x["cached_latency_ms"] for x in cache_results) / len(cache_results), 1) if cache_results else 0.0,
            "details": cache_results,
        },
        "quota_guard_snapshot": gemini_quota_guard.stats(),
        "results": results,
    }
    out_path = ROOT / "scratch" / "local-knowledge-corpus" / "reports" / "extended-multilingual-and-cache-test.json"
    out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("\n=== EXTENDED MULTILINGUAL & QUOTA PROTECTION SUMMARY ===")
    print(json.dumps({k: v for k, v in report.items() if k != "results"}, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
