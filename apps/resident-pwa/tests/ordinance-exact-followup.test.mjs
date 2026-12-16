import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
function load(path){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,URL,Date});return exports;}
const p=load("../lib/ai/verified-policy-grounding.ts"),m=load("../lib/ai/sora-chat-memory.ts");
const sources=["6955-2023","7026-2023"].map((n,i)=>({title:"Butuan Ordinance "+n+" — "+(i?"Traffic":"Gender and Development"),summary:i?"This ordinance covers transport and traffic management in Butuan City.":"This ordinance establishes the Smart Eco Gender and Development Code. The index is not the signed full text.",source_url:"https://sp.butuan.gov.ph/codes/",jurisdiction_scope:"butuan_city",authority:"city_code_index",status:"Published",verified_at:"2026-11-16"}));
const db={from(table){const q={select:()=>q,eq:()=>q,in:()=>q,or:()=>q,not:()=>q,limit:async()=>({data:table==="verified_legal_sources"?sources:table==="document_types"?[{name:"Certificate of Indigency",description:"Unrelated",requirements_json:[]}]:[],error:null})};return q;}};
test("specific ordinance excludes other years, traffic, and document services",async()=>{const x=await p.getVerifiedPolicyAnswer(db,"unsa pasabot anin Butuan Ordinance 6955-2023","ceb");assert.match(x.answer,/6955-2023/);assert.doesNotMatch(x.answer,/7026-2023|Indigency/);assert.equal(x.citations.length,1);assert.ok(x.answer.length<650);});
test("unknown ordinance never substitutes unrelated source",async()=>{const x=await p.getVerifiedPolicyAnswer(db,"Ordinance 9999-2023","ceb");assert.equal(x.citations.length,0);assert.equal(x.context_used,false);});
test("short followup uses nearest explicit same-chat ordinance only",()=>{const turns=[{sender:"user",message:"Butuan Ordinance 6955-2023"},{sender:"ai",message:"Reference"}];assert.equal(m.resolvePolicyFollowup("unsay naa ana?",turns),"Explain Butuan Ordinance 6955-2023");assert.equal(m.resolvePolicyFollowup("unsay naa ana?",[...turns,{sender:"user",message:"weather"}]),null);assert.equal(m.resolvePolicyFollowup("unsay naa ana?",[]),null);});

test("follow-up cannot turn another city ordinance into Butuan law",()=>{assert.equal(m.resolvePolicyFollowup("unsay naa ana?",[{sender:"user",message:"Quezon City Ordinance 6955-2023"}]),null);});

test("misspelled public city ordinance routes to city code only",async()=>{
  const q="waht is the butuan ordinace";
  assert.equal(p.isPolicyQuestion(q),true);
  assert.equal(p.publicPolicyAuditQuestion(q,p.normalizePolicyQuestion(q)),q);
  const x=await p.getVerifiedPolicyAnswer(db,q,"ceb");
  assert.match(x.answer,/6955-2023/);
  assert.doesNotMatch(x.answer,/Indigency/);
  assert.equal(x.context_used,true);
});
test("audit grammar never exposes arbitrary resident information",()=>{
  for(const q of ["what is the butuan ordinance my name is Juan","Butuan ordinance 6955-2023 call me at 09123456789","Butuan ordinance my email is a@b.com","ordinance my family has no food"]){
    assert.match(p.publicPolicyAuditQuestion(q,q),/^POLICY_QUERY:/);
    assert.doesNotMatch(p.publicPolicyAuditQuestion(q,q),/Juan|09123456789|a@b\.com|family/);
  }
});
