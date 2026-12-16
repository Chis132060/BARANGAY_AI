import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/ai/chat-audit.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,performance:{now:()=>120},console:{warn(){}}});
const userId="11111111-1111-4111-8111-111111111111",token="22222222-2222-4222-8222-222222222222",id="33333333-3333-4333-8333-333333333333";
function fixture({found=true,error=null,retry=false}={}){let predicates=[],records=[];const db={from(table){if(table==="chat_sessions"){const q={select(){return q},eq(k,v){predicates.push([k,v]);return q},maybeSingle:async()=>({data:found?{id}:null,error:null})};return q}return {insert:async r=>{records.push({...r});return {error:retry&&records.length===1?{code:"23503",message:"ai_audit_logs_session_id_fkey"}:error}}}}};return {db,predicates,records}}
const input={userId,sessionId:token,query:"SERVICE_INFO",answer:"Verified service",citations:[],startedAt:20};
test("local audit resolves owned database session and measures actual latency",async()=>{const f=fixture();assert.equal(await exports.writeFallbackAudit(f.db,input),true);assert.deepEqual(f.predicates,[["user_id",userId],["session_token",token]]);assert.equal(f.records[0].session_id,id);assert.equal(f.records[0].latency_ms,100)});
test("missing or foreign session does not discard audit or attach unowned ID",async()=>{const f=fixture({found:false});assert.equal(await exports.writeFallbackAudit(f.db,input),true);assert.equal(f.records[0].session_id,null)});
test("session deletion race retries exactly once without the session link",async()=>{const f=fixture({retry:true});assert.equal(await exports.writeFallbackAudit(f.db,input),true);assert.equal(f.records.length,2);assert.equal(f.records[1].session_id,null)});
test("permission failures are not retried or reported as success",async()=>{const f=fixture({error:{code:"42501",message:"denied"}});assert.equal(await exports.writeFallbackAudit(f.db,input),false);assert.equal(f.records.length,1)});
test("unauthenticated audit is rejected",async()=>{const f=fixture();assert.equal(await exports.writeFallbackAudit(f.db,{...input,userId:null}),false);assert.equal(f.records.length,0)});
