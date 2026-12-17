# BARANGAY_AI implementation progress — PR #209
Branch: fix/admin-knowledge-performance-20261216. Never merge or deploy before required verification and authorization.
## Previously verified
- 54eb6f18f503bf0cbcefacb9a3a30f0f32ca9c1c: all three CI workflows passed; both portal builds and regression steps passed.
- 4f659a324b17a961c5bcfad004296905d46b2373: title-derived category filter, unverified.
- b972d3aaf495500e65ff42345c9d69a94b1a6f1e: permission-checked PDF reader, unverified.
## Current changes
Original PDF draft creation, direct signed upload, ownership and byte validation, SHA-256 calculation, separate indexing, authenticated original-byte endpoint, UI links and private bucket SQL. Source-level regression guards added. New changes require CI and isolated fixture tests and authorized non-destructive production smoke verification. PDF revisions still use legacy text revision flow; native viewer printing depends on browser. No original files imported.
## Pending
- Apply the reviewed additive migration only at authorized release; validate policy and storage in isolated test fixtures; verify signed upload, access denial, download SHA-256, PDF rendering/printing, failed upload recovery, PDF revision preservation and indexing.
- Verify all categories, controls and duplicate handling; add persistent verified category metadata.
- 0/100 new verified documents imported. Obtain official sources, dedupe, record amendments, store originals, index and verify retrieval/citations. No placeholder data.
- 0/36 authenticated admin browser pages verified; all resident workflows, API, security, accessibility, cross-browser and performance testing outstanding.
- No separate staging environment is required or authorized. Do not use production records for mutation/security/load testing. Authenticated browser credentials are not available in this chat.
- CI commands: npm test --workspace=apps/admin-portal; npm test --workspace=apps/resident-pwa; npm run type-check --workspaces --if-present; npm run build:admin; npm run build:pwa.
- No production data mutations or deployment. Latest CI must pass; isolated fixture tests and authorized non-destructive production smoke verification, backups and explicit merge approval required.

## PDF integrity follow-up
- Base: 212f21148f5c6c6cd22ee4fefa1bbebadecacaf2. Portal quality gates succeeded; other jobs not rechecked here.
- Added server-side byte validator, immutable service-only checksum metadata, download checksum comparison and response header, additive SQL migration and runtime tests for corrupt/oversized/truncated files. Original text extraction is still browser-side; full structural validation and malicious PDF screening are not implemented. No database changes applied.
- The new runtime tests use synthetic signature fixtures, not legal documents. Execute npm test --workspace=apps/admin-portal; latest CI evidence pending.

## Shared admin authentication optimization
- Removed duplicate initial getSession, stabilized browser client, coalesced pending auth notifications and invalidated stale asynchronous role/permission responses. Source regression coverage added. No measured speedup or authenticated runtime verification yet.

## Browser test coverage
- Added browser runner that discovers all 36 protected Admin routes and tests anonymous access gates on Chromium desktop and Firefox mobile against an isolated local build; CI also checks unauthorized original-PDF access. Authenticated read-only mode can be executed with an explicitly authorized QA browser state, never logs credentials or resident data. Anonymous gate checks do not establish authenticated functionality or performance. New workflow results pending.

## Knowledge corpus import pipeline
- Added explicit-review, checksum-validated offline manifest preparation and guarded repeatable draft importer. No writes run. Seven government source search results recorded as unapproved candidates; full-page retrieval failed and legal/completeness review remains pending. 0/100 confirmed imported, 0 original files obtained. Added Python validation tests to existing PR workflow.

## Existing knowledge inventory and PDF publication workflow
- Production read-only audit: 31 documents (all active), 38 chunks, 29 file URLs, zero saved extracted_text and source_reference, nine legacy vector chunks, zero chunks with explicit active publication_status. Modern vector readiness and original official content need separate checks. No source authenticity or full-text verification claimed. No data changed.
- PDF upload now routes eligible approving-administrator attestations through existing source review and transactional indexing gates, including retry metadata. Added regression guard; UI derives known indexed, unknown index, review and failed counts from loaded records. Full-file storage for DOCX/TXT/MD still pending. 0/100 additional verified imports.

## Original file formats beyond PDF
- Added original DOCX/TXT/Markdown byte storage through the same private bucket, filename/MIME metadata, source type validation, checksum verification, and download handling. Manual entries and text-only revisions identified as manual. TXT/Markdown text checked against original bytes. DOCX central-directory structural checks reject unsafe entries and excessive declared expansion; not malware scanning. PDF/DOCX extraction remains browser-side; OCR and independent full-content matching pending.
- Added runtime fixtures and additive migration; not applied to production. New CI verification pending. No additional document imports.

## Read-only inventory artifact
- Saved individual metadata findings for all 31 existing documents in docs/knowledge/existing-knowledge-audit-2026-12-16.json. Modern Gemini and local embedding tables have zero rows; all 38 chunks have keyword vectors. Catalog has 29 published, verification-dated entries; exact title+file URL links: 29. No changes to existing knowledge or resident records.

## Official source acquisition
- Expanded discovery manifest from 7 to 26 document identities; RA 11032 and RA 11313 marked already present. All remain unapproved as complete imports. Added official government alternative URLs for two laws, bounded HTTPS collection, byte checksums, candidate extraction and offline tests. Existing Python CI job now attempts retrieval and publishes actual original-byte artifacts and per-source failure evidence. Collection is not legal review, activation, or ingestion. No production writes. 0/100 imported until verified records actually exist.

## Canonical original-file ingestion and audit correction
- Corrected publication evidence: chunk enum is approved/draft, not active. 28 approved chunks in 28 documents, 10 draft chunks in 3 documents. Earlier zero-active-chunk count described a nonexistent status and does not measure approval. Per-record JSON corrected. Modern vectors still zero.
- API extracts canonical content from checksum-verified original bytes in a time-/CPU-/memory-bounded child process; PDF via pinned pypdf, DOCX via bounded XML ZIP parsing, UTF-8 text directly. Blank/scanned pages and unsafe/invalid documents fail closed into review; OCR not implemented. File approval uses saved extracted content, not submitted browser text. Existing legacy no-original drafts remain compatible. Added isolated fixtures and CI step. No migration or import executed. Latest CI pending.

## Existing embedding repair
- Production read-only query returned zero ingestion_jobs. Added explicitly authorized bounded repair CLI for existing active documents, dry-run default, provider check, per-document index status evidence and no publication changes. Gemini REST requests explicitly specify the existing 3072-dimensional vector space. Runtime provider and production repair not executed; approval required. Added dry-run test.

## CI regression repair
- 6cab36d PR run 49827065406: Chromium 36/36 anonymous access gates passed; Firefox 1/36 passed, 35 assertion failures after first navigation. Existing test rejected HTTP 304 cache revalidation as failure; use fresh page per navigation, accept valid 304 only with unchanged redirect/password/error assertions, record assertion message. Root cause remains provisional until retest. API original extraction 3/3, import/collection fixture tests 7/7 passed. Actual source download 0/24 (two already-existing identities skipped). Collection report artifact 17013831480. No imports.

## Master plan — unified processor integration (first increment)
- Base 63c15c53: all three CI workflows passed, 96 Admin / 253 Resident tests, 72 anonymous browser gates, 3 canonical extraction fixtures; no production imports. Added fail-closed internal bearer authentication to existing processor; disabled remote URL endpoint and removed unsanitized fallback; optional localhost hybrid configuration and physical-page comparison with structured JSON output. API canonical extractor optionally calls existing processor using checksum-verified bytes (no external service created). Default pypdf preserved. Added/updated contract tests and wired into PR CI. Limitations: complete flag checks page coverage only, not OCR quality; advanced structured result not persisted through plain-text ingestion yet; worker timeout/CPU capacity, Java/hybrid runtime, and browser scan upload still pending. No production settings changed.

## Master plan — server-only original extraction
- File selection now performs only size/header checks; PDF and DOCX no longer require browser-readable text. Browser TXT/MD text extraction also removed; selected file is authoritative. Manual entries still require text. API accepts empty submitted text only with a valid original checksum, verifies stored bytes, and rejects original claims on manual records. Advanced and fallback PDF extraction now share structural validation. Added scan-upload regression and empty-text/checksum fixture coverage. Actual hybrid OCR, durable extraction jobs, page/section persistence, and latest CI remain unverified. No production writes.

## Master plan — embedding queue continuation
- Added opt-in existing API lifespan worker (KNOWLEDGE_EMBEDDING_WORKER_ENABLED, default false), one persisted batch per cycle, bounded poll interval and graceful stop. Existing upload requests remain bounded to one batch; configured worker resumes queued remainder without additional hosting. Existing repair CLI processes up to 20 batches per document and reports incomplete readiness as nonzero exit. Added isolated worker recovery tests. Automatic extraction/publication jobs still pending. No live provider call, production setting, or data change.

## Master plan — original HTML, provenance and import safety
- Reconciled original storage SQL into canonical supabase/migrations directory (historic infra copies replaced by pointers). Added repeatable constraints, unique checksum index (no deletes), official HTML source type and attachment-only delivery, category field and RLS-protected reviewed provenance table. API/HTML extraction uses passive HTMLParser; no active content served inline. Bulk importer checks authorized actor and target before writes, compares canonical extraction with reviewed text for the batch, persists HTML bytes, metadata, legal version/jurisdiction and category, includes legacy file_url deduplication, disallows API redirects. Existing file-type selector locked after file selection. New code/tests pending CI and actual isolated SQL validation. No database changes or imported records. Original source download attempt for RA 11861 from official Senate PDF failed in local container; 0/100 still.

## Master plan — fix CI import and bound existing Java worker
- Actual CI run 49835725453 failed on test_embedding_worker import (ModuleNotFoundError: dotenv). Moved dependency-light worker to services/ingestion to avoid eager provider imports; same runtime behavior, no disabled tests. Existing processor now uses a separate killable process with one concurrent extraction, Linux process-group cancellation, bounded Java heap and output size. Validates PDF structure before Java; added timeout test and real two-page Java extraction fixture, pinned ODL 2.6.0 and wired JDK/real test into existing CI. Native fixture and hybrid OCR execution remain pending; no paid services or production settings changed.

## Migration syntax correction
- Corrected two malformed SHA-256 CHECK constraints in the still-unapplied provenance migration. Reviewed literal SQL; live database unchanged. Isolated database execution remains required before release.

## Operational continuation — extraction evidence
- 46cd997 CI: Python job 153560966203 passed, including 32 PDF processor tests (actual native Java fixture), three canonical extraction and three worker tests. Portal quality and resident/admin workflows passed. Collector again downloaded 0 of 24 attempted new sources. Alternate direct download tool failed for official ERC PDF and PCW HTML RA 11861. No documents counted.
- Added transactionally stored canonical extraction hashes, structured output, physical page coverage and pypdf chunk page numbers. Original-required drafts cannot activate without matching extraction evidence; legacy active records remain unchanged. Advanced engine does not invent page numbers from Markdown. Added runtime fixture coverage; SQL and new CI pending. No production writes.

## Operational verification — hybrid OCR and SQL fixtures
- Added mandatory real hybrid OCR CI job using existing ODL 2.6.0, local Tesseract English/Filipino, generated actual image-only and mixed PDFs, page coverage/content assertions, elapsed time and peak child memory evidence. Added native multi-column/table structured-output assertion; no mocked OCR passes. Added isolated PostgreSQL 16 fixture for original migrations, idempotence, duplicate hash, checksum, page metadata and activation guard. Fixture models the existing draft RPC; it is not full Supabase storage integration or live RLS verification. Java child process now gets allowlisted environment. No production changes. Latest tests not yet executed.

## Operational continuation — durable original upload processing
- Original upload finalization now persists an authorized, idempotent processing job after checksum validation instead of waiting for extraction in the browser request. Existing opt-in API worker claims one job at a time with lease recovery, bounded retry/backoff, and persistent status. It extracts checksum-verified bytes, resumes existing evidence, queues embeddings, verifies index counts, rechecks reviewer permission and uses transactional publication only for eligible public nonrevisions. Advanced/OCR fidelity warnings require matching reviewed provenance rather than automatic activation. Admin UI shows persisted job status and polls while pending. Existing worker flag must be enabled after authorized release; no production writes/configuration changed. Tests cover publication gating and isolated SQL lease behavior. Full authenticated upload-to-Ate-Sora E2E, manual recovery of abandoned pre-finalization uploads and provider generation remain outstanding. Previous 46cd997 all 3 workflows passed.

## Executed verification and hybrid dependency fix
- Baseline 46cd997 all 3 workflows passed. Commit 7cbeac7 PR run 49839302562: isolated PostgreSQL migration/guard fixture passed (job 153568453734); native PDF suite 33/33 passed including actual multi-column/table extraction; canonical extraction 5/5 passed (job 153568453800). Hybrid OCR job 153568452877 failed before extraction because Ubuntu package tesseract-ocr-tgl was unavailable. Fixed installation to use official Tesseract release 4.00 Tagalog traineddata, with language presence check. Hybrid OCR has not yet passed. All 24 acquisition attempts again failed. New durable-worker CI pending; no production mutations.

## Follow-up regression repair
- Admin regression run 49839977575 failed because the existing legacy-compatibility fixture did not implement the newly queried processing jobs table. Extended fixture with authorized status, missing schema and denied permission cases; no existing assertions removed. Isolated SQL run 49839977655 job 153570903851 passed including durable job lease checks. Hybrid dependency job 153570903735 failed before OCR; inspect rerun after dependency correction. No production changes.

- Hybrid job 153570903735 successfully installed Tagalog language data but failed pip resolution: Docling hybrid requires HTTPX >=0.28, conflicting with the processor's <0.28 cap. Updated the dedicated processor constraint to >=0.28.1,<1 and retained all API and native extraction tests. Hybrid processing itself still unverified.

## Grounded answer and citation repair
- Added exact retrieved-quote, numeric claim, citation membership and answer coverage checks for document-only RAG; failed validation returns localized abstention, not PASS. This is deterministic protection, not semantic entailment proof. Live tool answer path remains compatible. Enrich retrieval with authorized parent title/source and persisted chunk metadata; resident citation strings show actual pages/sections if present. Optional agent returns the validated backend answer instead of an unchecked paraphrase. Added isolated tests, CI pending. No production data or provider calls. Downloaded previous CI artifact 17019044367 and verified it contains only failure report (no originals); local direct retrieval also failed DNS resolution.

## OCR runner repository correction
- Run 49841845845 / job 153577518919 reported Microsoft Ubuntu repository HTTP 403 during apt update (before OCR). Restrict this job's apt invocations to the existing Ubuntu deb822 source file via job-local sourceparts and /dev/null sourcelist. Keep Ubuntu signature verification unchanged; no global runner source edits. Actual hybrid OCR result pending. No production changes.

## 2026-12-17 | Hybrid client and source collection
- PR run 49843470043 passed the Ubuntu install and started Docling. Job 153583269945 then failed in extraction before the first conversion request. OpenDataLoader 2.6.0 builds CLI arguments from strings. Pass the 120000 ms hybrid timeout as a string. Retain sanitization, loopback restriction and disabled fallback.
- Standalone local English Tesseract read the amount, date, section and Tagalog sentence from both fixture images. Hybrid CI now checks those fields, both languages and pip compatibility, records separate server and worker CPU and high-water RSS, and saves fixture bytes and structured results. Awaiting runtime result.
- Added HTTPS Senate archive fallback for Republic Acts, HTTP status and transport diagnostics, and rejection of challenge pages and missing act identities. Successful downloads still require review. No production writes.

## 2026-12-17 | Verified OCR and isolated ingestion
- All three workflows passed at 7f6dfc9. Real hybrid job 154121934195, run 49999455636, artifact 17090212717 (PDFs, extracted JSON, logs, packages and languages) confirms English and Tagalog installed, OpenDataLoader 2.6.0, Docling 2.159.1. The scan covered 1/1 in 3.645 s, backend/worker CPU 3.530/1.671 s, server/child high-water RSS 1937872/105424 KiB. Mixed covered 2/2 in 3.238 s, CPU 3.310/1.878 s, high-water RSS 2061528/114624 KiB. Separate lifetime peaks cannot be summed as simultaneous memory. Verified sections 7 and 8, 1500 pesos, 15 June 2025, Tagalog text and digital procedure in the evidence.
- Source report 17089889870 had 24 TLS verification failures and 17 HTTP 403 responses, zero downloads. No certificate exceptions. Production Railway variable names lacked the worker opt-in and processor URL/token. No production changes.
- Added transactional upload metadata and queue registration, an atomic lease-checked publication overload, a shared draft ingestion module, stale embedding completion fencing, local model load retries and isolation of document claims from empty tool results. New CLI fixture targets loopback Auth, Storage, pgvector and real local embeddings. Awaiting run. No generative accuracy result.

## 2026-12-17 | Verified private-storage retrieval and broader acquisition
- Commit 9124045, run 50008696513, job 154152515214 passed with temporary Supabase Auth sessions, signed private uploads, resident denial, checksum rejection, duplicate finalization, expired claim recovery, injected extraction and embedding timeouts, real local MiniLM (384 dimensions), completed pgvector jobs and publication. Worker processing and activation took TXT 1.539 s including injected faults, MD 0.272 s, PDF 0.413 s and DOCX 0.283 s. All four fixtures ranked first via keyword, semantic and hybrid retrieval. Extractive evidence checks and archive exclusion passed. This measured fixture retrieval, not generated resident answer accuracy.
- Added acquisition-100.json and recovery-31.json plus offline byte intake. All 31 IDs match the prior snapshot. The 100 unique targets exclude the existing act identities and distinguish implementing rules. Official indexed locators include catalog entries that require following a digital resource. Browser checks for RA 11861 returned an HTTP/2 protocol error at the E-Library and HTTP 521 at the Senate. No full-text or current-law certification is implied.
- Added same-tab interrupted-upload recovery with renewed signed URLs and byte comparison, persisted categorization, conservative OCR page alignment, page/section citations and amount/identifier checks. Expanded runtime gate through the authenticated local PDF endpoint. Local API tests 15 passed, original-upload tests 5 passed, collector tests 4 passed. Original browser regression assertion now requires the additional SHA-256 argument. No production modifications.
