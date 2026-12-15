import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const code=ts.transpileModule(readFileSync(new URL("../lib/supabase/admin.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const make=(claims)=>"synthetic."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".signature";
function run(key){let calls=0;const exports={};vm.runInNewContext(code,{exports,require:n=>n==="server-only"?{}:{createClient:()=>{calls++;return {}}},process:{env:{NODE_ENV:"production",NEXT_PUBLIC_SUPABASE_URL:"https://qa-project.supabase.co",NEXT_PUBLIC_SUPABASE_ANON_KEY:"sb_publishable_example",SUPABASE_SERVICE_ROLE_KEY:key}},URL,Buffer,Date});return {call:()=>exports.createAdminClient(),calls:()=>calls}}
test("multiline dotenv input fails before constructing any client without echoing the key",()=>{const secret="SUPABASE_SERVICE_ROLE_KEY=synthetic\nSUPABASE_SERVICE_ROLE_KEY=private-test";const h=run(secret);assert.throws(h.call,e=>/credential format/.test(e.message)&&!e.message.includes("private-test"));assert.equal(h.calls(),0)});
test("publishable or wrong-project legacy JWT is rejected",()=>{for(const key of ["sb_publishable_example",make({role:"anon",ref:"qa-project"}),make({role:"service_role",ref:"wrong"}),make({role:"service_role",ref:"qa-project",exp:1})]){const h=run(key);assert.throws(h.call,/credential/);assert.equal(h.calls(),0)}});
test("valid-shaped server-only credentials construct a client",()=>{for(const key of ["sb_secret_synthetic",make({role:"service_role",ref:"qa-project",exp:4102444800})]){const h=run(key);h.call();assert.equal(h.calls(),1)}});
