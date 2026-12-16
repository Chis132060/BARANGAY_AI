import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const s=readFileSync(new URL("../app/(dashboard)/knowledge/page.tsx",import.meta.url),"utf8");
test("audit refresh is bounded and cleans up",()=>{assert.match(s,/setInterval\(refreshVisible, 15000\)/);assert.match(s,/clearInterval\(timer\)/);assert.match(s,/activeTab !== "audit"/);assert.match(s,/visibilityState === "visible"/);assert.match(s,/auditInFlight.current/)});
test("audit queries newest explicit fields without requesting user identity",()=>{assert.match(s,/\.order\("created_at", \{ ascending: false, nullsFirst: false \}\)/);assert.match(s,/\.order\("id", \{ ascending: false \}\)\.limit\(50\)/);assert.doesNotMatch(s,/\.from\("ai_audit_logs"\)\s*\.select\("\*"\)/);assert.match(s,/Asia\/Manila/)});
test("missing latency and review state are not presented as training",()=>{assert.match(s,/Not measured/);assert.match(s,/stats.avgLatency === null/);assert.match(s,/Needs review/);assert.match(s,/not training data/)});
