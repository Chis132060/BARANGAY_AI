import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const page = read("../app/(dashboard)/knowledge/page.tsx");
const actions = read("../app/(dashboard)/knowledge/actions.ts");
const route = read("../app/api/documents/knowledge-original/route.ts");

test("edit, draft revision, Word export, and print-extracted-text actions are removed from the viewer", () => {
  assert.doesNotMatch(page, /Edit as Draft Revision/);
  assert.doesNotMatch(page, /Download editable Word/);
  assert.doesNotMatch(page, /Print extracted text/);
  assert.doesNotMatch(page, /word-export|createKnowledgeWord/);
  assert.doesNotMatch(page, /title="Edit as draft revision"/);
  assert.equal(existsSync(new URL("../app/(dashboard)/knowledge/word-export.ts", import.meta.url)), false);
});

test("viewer opens immediately with cached summary and lazy-loads original PDF only on action", () => {
  assert.match(page, /summaryCacheRef/);
  assert.match(page, /activeViewRequestRef/);
  assert.match(page, /inFlightViewsRef/);
  assert.match(page, /View Original PDF/);
  assert.match(page, /Print PDF/);
  assert.match(page, /Download Original PDF/);
  assert.match(page, /Original document unavailable/);
  assert.match(page, /Summarized Knowledge Preview/);
  // Modal header must not falsely display total stored chunks as indexed chunks
  assert.doesNotMatch(page, /\{viewing\.chunkCount\} indexed chunks/);
});

test("original PDF endpoint serves inline PDFs with browser-native PDF CSP while keeping non-PDFs sandboxed", () => {
  assert.match(route, /const isPdf = original\.mime === "application\/pdf"/);
  assert.match(route, /frame-ancestors 'self'/);
  assert.match(route, /"sandbox"/);
});

test("server actions parallelize metadata reads and expose original file availability", () => {
  assert.match(actions, /Promise\.all\(\[/);
  assert.match(actions, /knowledge_original_files/);
  assert.match(actions, /original_available/);
  assert.match(actions, /buildDocumentSummary/);
});

test("Add Knowledge Document uses a pop-up modal instead of a permanently expanded form", () => {
  assert.match(page, /Add Knowledge Document/);
  assert.match(page, /<Plus className="h-4 w-4" \/>/);
  assert.match(page, /aria-labelledby="add-knowledge-modal-title"/);
  assert.match(page, /UPLOAD_PIPELINE_STEPS/);
  assert.match(page, /onDragOver=/);
  assert.match(page, /requestCloseUploadModal/);
  assert.doesNotMatch(page, /hidden=\{!showUpload\}/);
});
