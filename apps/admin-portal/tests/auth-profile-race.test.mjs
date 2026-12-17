import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../components/auth-provider.tsx",import.meta.url),"utf8");
test("admin auth initialization uses one session subscription and stable client",()=>{
 assert.match(source,/useMemo\(\(\) => createClient\(\), \[\]\)/);
 assert.doesNotMatch(source,/supabase\.auth\.getSession\(/);
 assert.match(source,/supabase\.auth\.onAuthStateChange/);
});
test("stale profile responses cannot restore permissions after session change",()=>{
 assert.match(source,/\+\+generation.current/);
 assert.match(source,/active && generation.current === version/);
 assert.match(source,/if \(!isCurrent\(\)\) return;[\s\S]*?setPermissions\(next\)/);
 assert.match(source,/setPermissions\(\{\}\)/);
});
