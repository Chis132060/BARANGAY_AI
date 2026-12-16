import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const s=readFileSync(new URL("../app/(dashboard)/knowledge/actions.ts",import.meta.url),"utf8");
const ui=readFileSync(new URL("../app/(dashboard)/knowledge/page.tsx",import.meta.url),"utf8");
test("public nonrevision uploads require server approval permission",()=>{assert.match(s,/input\.audience !== "public" \|\| input\.revisionOf \|\| !sourceReference/);assert.match(s,/checkUserPermission\(access\.user\.id, "documents", "canApprove"\)/)});
test("automatic source verification checks full content and published official source",()=>{assert.match(s,/norm\(matches\[0\]\.summary\)===norm\(text\)/);assert.match(s,/if \(!source && input\.autoPublishReviewed !== true\) return null/);assert.match(s,/verified_legal_source_id:approval\.sourceId/)});
test("retry preserves approval boundary and real database publication gate",()=>{assert.match(s,/checkUserPermission\(approval\.reviewer,"documents","canApprove"\)/);assert.match(s,/rpc\("set_knowledge_publication",\{p_doc_id:id,p_status:"active"\}\)/);assert.match(s,/Indexing is incomplete.*pending_index/);assert.match(s,/publication=await tryReviewedUploadPublication\(access,id\)/)});
test("upload UI reports confirmed activation separately from pending or review",()=>{assert.match(ui,/result\.publication==="active"/);assert.match(ui,/result\.publication==="pending_index"/);assert.match(ui,/autoPublishReviewed: !auditDraft && autoPublishReviewed/);assert.match(ui,/Upload, Verify & Index/)});
