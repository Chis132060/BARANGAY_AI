import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("original upload is separate from text and requires ownership before indexing",()=>{
 const a=read("../app/(dashboard)/knowledge/actions.ts");
 assert.match(a,/createSignedUploadUrl\(doc.id\+"\/original.pdf",\{upsert:false\}\)/);
 assert.match(a,/owner\?\.uploaded_by!==access.user.id/);
 assert.match(a,/inspectOriginalPdf\(bytes\)/);
 assert.match(a,/expected.sha256!==actual.sha256/);
 const p=read("../app/(dashboard)/knowledge/page.tsx");
 assert.match(p,/uploadToSignedUrl\(draft.path,draft.token,originalPdf/);
 assert.match(p,/finalizeOriginalPdfUpload\(draft.id,textContent\)/);
});
test("original endpoint preserves bytes and private access",()=>{
 const r=read("../app/api/documents/knowledge-original/route.ts");
 assert.match(r,/readOriginalKnowledgePdf\(id\)/);
 assert.match(r,/await original.file.arrayBuffer\(\)/);
 assert.match(r,/X-Content-SHA256/);
 assert.match(r,/private, no-store/);
 assert.match(r,/attachment/);
});
test("category filtering is combined with status and search",()=>{
 const p=read("../app/(dashboard)/knowledge/page.tsx");
 assert.match(p,/aria-label="Filter by category"/);
 assert.match(p,/knowledgeCategory\(doc.title\) === categoryFilter/);
});
