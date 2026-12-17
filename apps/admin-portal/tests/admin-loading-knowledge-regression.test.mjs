import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
test("knowledge library provides search, status filter and bounded visible list", () => {
 const page = read("../app/(dashboard)/knowledge/page.tsx");
 assert.match(page, /aria-label="Search knowledge documents"/);
 assert.match(page, /aria-label="Filter by status"/);
 assert.match(page, /visibleDocs\.map/);
 assert.match(page, /filteredDocs\.slice\(\(currentPage - 1\) \* 20, currentPage \* 20\)/);
 assert.match(page, /Add Knowledge Document/);
 assert.match(page, /showUpload && \(/);
});
test("knowledge listing excludes full extracted text from data request", () => {
 const action = read("../app/(dashboard)/knowledge/actions.ts").split("export async function listKnowledgeDocuments()")[1].split("export async function viewKnowledgeDocument")[0];
 assert.match(action, /readList\(LEGACY_FIELDS \+ ",description,source_reference,revision_of"\)/);
 assert.doesNotMatch(action, /readList\(MODERN_FIELDS\)/);
 assert.match(action, /authorizeActor\("canView"\)/);
});
test("resident optional avatar lookups have a bounded deadline", () => {
 const action = read("../app/(dashboard)/residents/actions.ts").split("export async function fetchResidents")[1].split("export interface HouseholdListItem")[0];
 assert.match(action, /Promise\.race/);
 assert.match(action, /setTimeout\(resolve, 1200\)/);
 assert.match(action, /avatarExpired = true/);
 assert.match(action, /checkUserPermission/);
});
test("middleware resolves database role in one joined request and fails closed", () => {
 const source = read("../middleware.ts");
 assert.match(source, /select\("role_id, role:roles\(name\)"\)/);
 assert.doesNotMatch(source, /\.from\("roles"\)/);
 assert.match(source, /roleLookupFailed = !userRole/);
 assert.match(source, /if \(user && !isPublic && roleLookupFailed\)/);
});
