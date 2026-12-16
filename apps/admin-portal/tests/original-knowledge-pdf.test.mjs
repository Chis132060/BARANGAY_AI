import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("original upload is separate from text and requires ownership before indexing",()=>{
 const a=read("../app/(dashboard)/knowledge/actions.ts");
 assert.match(a,/createSignedUploadUrl\(doc.id\+"\/original."\+input.sourceType,\{upsert:false\}\)/);
 assert.match(a,/owner\?\.uploaded_by!==access.user.id/);
 assert.match(a,/inspectOriginalFile\(doc.source_type,bytes\)/);
 assert.match(a,/expected.sha256!==actual.sha256/);
 const p=read("../app/(dashboard)/knowledge/page.tsx");
 assert.match(p,/uploadToSignedUrl\(draft.path,draft.token,originalFile/);
 assert.match(p,/finalizeOriginalFileUpload\(draft.id,textContent,originalFile.name,input.autoPublishReviewed\)/);
});
test("original endpoint preserves bytes and private access",()=>{
 const r=read("../app/api/documents/knowledge-original/route.ts");
 assert.match(r,/readOriginalKnowledgeFile\(id\)/);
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

test("original PDF activation uses the existing authorized review and index gate",()=>{
 const a=read("../app/(dashboard)/knowledge/actions.ts").split("export async function finalizeOriginalFileUpload")[1].split("export async function readOriginalKnowledgeFile")[0];
 assert.match(a,/prepareUploadPublication/);
 assert.match(a,/rememberUploadPublication/);
 assert.match(a,/tryReviewedUploadPublication/);
 assert.ok(a.indexOf("inspectOriginalFile")<a.indexOf("prepareUploadPublication"));
});

test("file selection does not require browser text or reject image-only PDFs",()=>{
 const p=read("../app/(dashboard)/knowledge/page.tsx");
 const file=p.split("const handleFileChange")[1].split("const clearForm")[0];
 assert.doesNotMatch(file,/getTextContent|extractRawText|No readable text found/);
 assert.match(p,/!title.trim\(\) \|\| \(!originalFile && !textContent.trim\(\)\)/);
 const a=read("../app/(dashboard)/knowledge/actions.ts");
 assert.match(a,/text:decoded\?\.trim\(\) \?\? ""/);
});
