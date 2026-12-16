import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import {webcrypto} from "node:crypto";
const src=readFileSync(new URL("../app/(dashboard)/knowledge/actions.ts",import.meta.url),"utf8");
const manifest=JSON.parse(src.match(/const IMPORTED_CATALOG_ACTIVE: Record<string,string> = (\{[^\n]+\});/)[1]);
const id=Object.keys(manifest)[0],title="Synthetic verified reference",url="https://example.gov.ph/source";
const content="Synthetic source fixture, not resident information.";
const fixtureHash=Buffer.from(await webcrypto.subtle.digest("SHA-256",new TextEncoder().encode(content))).toString("hex");
const code=ts.transpileModule(src.replace(manifest[id],fixtureHash),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture({role="Staff",permission=true,status="active",audience="public",changed=false,sourceStatus="Published",sourceUrl=url}={}){
 let privileged=0,reads=0;
 const session={auth:{getUser:async()=>({data:{user:{id}},error:null})},from(table){
 const q={fields:"",select(v){this.fields=v;return this},eq(){return this},not(){return this},limit(){return this},maybeSingle(){return this},then(ok,bad){
 let res;if(table==="users")res={data:{role:{name:role}},error:null};
 else if(table==="knowledge_docs")res=this.fields.includes("description")?{data:null,error:{code:"42703",message:"column description does not exist"}}:{data:{id,title,file_url:url,source_type:"manual",audience,status,created_at:"2026-12-16"},error:null};
 else if(table==="verified_legal_sources"){reads++;res={data:{title,summary:changed?"changed text":content,source_url:sourceUrl,status:sourceStatus,verified_at:"2026-12-16"},error:null};}
 else throw Error(table);return Promise.resolve(res).then(ok,bad);
 }};return q}};
 const exports={};vm.runInNewContext(code,{exports,require:n=>n.includes("supabase/server")?{createClient:()=>session}:n.includes("supabase/admin")?{createAdminClient:()=>{privileged++;throw Error("Not needed")}}:{checkUserPermission:async()=>permission},crypto:webcrypto,TextEncoder,console:{warn(){}},process,AbortSignal,fetch});
 return {api:exports,counts:()=>({privileged,reads})};
}
test("manifest contains exactly 14 imported snapshots",()=>{assert.equal(Object.keys(manifest).length,14);assert.ok(Object.values(manifest).every(v=>/^[a-f0-9]{64}$/.test(v)))});
test("authorized staff views matching active reference without privileged credentials",async()=>{const f=fixture();const r=await f.api.viewKnowledgeDocument(id);assert.equal(r.text,content);assert.equal(r.source_reference,url);assert.equal(r.status,"active");assert.equal(f.counts().privileged,0)});
test("resident and permission denial never read catalog",async()=>{for(const opts of [{role:"Resident"},{permission:false}]){const f=fixture(opts);await assert.rejects(f.api.viewKnowledgeDocument(id),/permission required/);assert.equal(f.counts().reads,0)}});
test("changed, unpublished, wrong source, and wrong document scope fail closed",async()=>{for(const opts of [{changed:true},{sourceStatus:"Archived"},{sourceUrl:"https://other.gov.ph/"},{status:"draft"},{audience:"staff"}]){const f=fixture(opts);await assert.rejects(f.api.viewKnowledgeDocument(id));assert.equal(f.counts().privileged,0)}});
