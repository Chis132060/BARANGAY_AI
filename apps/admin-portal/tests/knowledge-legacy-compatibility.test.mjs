import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const code=ts.transpileModule(readFileSync(new URL("../app/(dashboard)/knowledge/actions.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const id="f0000000-0000-4000-8000-000000000001";
const missing={code:"42703",message:"column knowledge_docs.description does not exist"};
const records=Array.from({length:17},(_,i)=>({id:i===0?id:"doc-"+i,title:"Synthetic "+i,source_type:"txt",audience:"public",status:"active",created_at:"2026-12-01"}));
function fixture({mode="legacy",role="Super Admin",allowed=true,authenticated=true,docs=records,adminBroken=false}={}) {
 let privileged=0,writes=0,sessionReads=0;
 function client(isAdmin){
 return {auth:{getUser:async()=>({data:{user:authenticated?{id}:null},error:null})},from(table){
 const q={fields:"",single:false,filter:null,audiences:null,select(v){this.fields=v;return this},order(){return this},in(k,v){this.audiences=v;return this},eq(k,v){this.filter=[k,v];return this},maybeSingle(){this.single=true;return this},limit(){return this},range(){return this},insert(){writes++;throw Error("unexpected write")},then(ok,bad){
 if(!isAdmin)sessionReads++;
 let result;
 if(table==="users")result={data:{role:{name:role}},error:null};
 else if(table==="knowledge_processing_jobs")result=mode==="jobsMissing"?{data:null,error:{code:"PGRST205"}}:mode==="jobsDenied"?{data:null,error:{code:"42501"}}:{data:[{doc_id:id,state:"indexing",error_code:null}].filter(d=>!this.audiences||this.audiences.includes(d.doc_id)),error:null};
 else if(table==="knowledge_original_files")result=mode==="originalsMissing"||mode==="jobsMissing"?{data:null,error:{code:"PGRST205"}}:mode==="originalsDenied"?{data:null,error:{code:"42501"}}:{data:[{doc_id:id,original_filename:"ra-9994.pdf",mime_type:"application/pdf",size_bytes:4096}].filter(d=>!this.audiences||this.audiences.includes(d.doc_id)),error:null};
 else if(table==="knowledge_chunks")result={data:[{doc_id:id,chunk_index:0,content:"Synthetic recovered text"}],error:null};
 else if(table==="knowledge_docs"){
 if(mode==="denied")result={data:null,error:{code:"42501",message:"permission denied"}};
 else if(mode==="legacy"&&this.fields.includes("description"))result={data:null,error:missing};
 else {let rows=docs.filter(d=>(!this.audiences||this.audiences.includes(d.audience))&&(!this.filter||d[this.filter[0]]===this.filter[1]));result={data:this.single?(rows[0]??null):rows,error:null}}
 }else throw Error(table);
 return Promise.resolve(result).then(ok,bad)
 }};return q
 },rpc:async()=>mode==="rpcMissing"?{data:null,error:{code:"PGRST202",message:"Could not find knowledge_index_status"}}:{data:[],error:null}}
 }
 const exports={}; const session=client(false),admin=client(true);
 vm.runInNewContext(code,{exports,require:(name)=>name.includes("supabase/server")?{createClient:()=>session}:name.includes("supabase/admin")?{createAdminClient:()=>{privileged++;if(adminBroken)throw Error("invalid server credential");return admin}}:name.includes("rbac-actions")?{checkUserPermission:async()=>allowed}:null,console:{warn(){},error(){}},process,AbortSignal,fetch});
 return {api:exports,counts:()=>({privileged,writes,sessionReads})}
}
test("legacy listing uses authenticated staff RLS even if admin credential fails",async()=>{const h=fixture({adminBroken:true});const v=await h.api.listKnowledgeDocuments();assert.equal(v.documents.length,17);assert.equal(v.migrationReady,false);assert.equal(h.counts().privileged,0)});
test("missing module permission denies before any database read",async()=>{const h=fixture({allowed:false});await assert.rejects(h.api.listKnowledgeDocuments(),/permission required/);assert.equal(h.counts().sessionReads,0);assert.equal(h.counts().privileged,0)});
test("Resident is denied even with an erroneous module grant",async()=>{const h=fixture({role:"Resident"});await assert.rejects(h.api.listKnowledgeDocuments(),/permission required/);assert.equal(h.counts().privileged,0)});
test("unauthenticated caller rejected",async()=>{const h=fixture({authenticated:false});await assert.rejects(h.api.listKnowledgeDocuments(),/permission required/);assert.equal(h.counts().privileged,0)});
test("staff list excludes admin-only metadata",async()=>{const h=fixture({role:"Staff",docs:[{...records[0],audience:"admin"},...records.slice(1)]});assert.equal((await h.api.listKnowledgeDocuments()).documents.length,16);await assert.rejects(h.api.viewKnowledgeDocument(id),/not found or not permitted/)});
test("legacy stored text stays server-only",async()=>{const h=fixture();const v=await h.api.viewKnowledgeDocument(id);assert.equal(v.text,"Synthetic recovered text");assert.equal(v.reconstructed,true);assert.equal(h.counts().privileged,1);const broken=fixture({adminBroken:true});await assert.rejects(broken.api.viewKnowledgeDocument(id),/invalid server credential/)});
test("legacy mutations fail before writing",async()=>{const h=fixture();for(const [f,args] of [["saveKnowledgeDraft",[{}]],["setKnowledgeDocumentStatus",[id,"active",true]],["retryKnowledgeIndex",[id]]])await assert.rejects(h.api[f](...args),/schema is not ready/);assert.equal(h.counts().writes,0)});
test("permission error is not treated as legacy schema",async()=>{const h=fixture({mode:"denied"});await assert.rejects(h.api.listKnowledgeDocuments(),/could not be loaded/)});
test("migrated path uses backend, missing status RPC does not imply ready",async()=>{const h=fixture({mode:"modern"});assert.equal((await h.api.listKnowledgeDocuments()).migrationReady,true);assert.equal(h.counts().privileged,1);const broken=fixture({mode:"rpcMissing"});const v=await broken.api.listKnowledgeDocuments();assert.equal(v.documents.length,17);assert.equal(v.migrationReady,false);await assert.rejects(broken.api.retryKnowledgeIndex(id),/indexing is not ready/)});

test("safe viewer result does not expose server credential errors",async()=>{const h=fixture({adminBroken:true});const result=await h.api.openKnowledgeDocument(id);assert.equal(result.ok,false);assert.match(result.error,/server could not access/);assert.doesNotMatch(result.error,/invalid server credential/)});
test("legacy admin-only document denied before privileged lookup",async()=>{const h=fixture({role:"Staff",docs:[{...records[0],audience:"admin"}]});const result=await h.api.openKnowledgeDocument(id);assert.equal(result.ok,false);assert.equal(h.counts().privileged,0)});

test("processing state is visible only for authorized listed documents",async()=>{const h=fixture({mode:"modern"});const v=await h.api.listKnowledgeDocuments();assert.equal(v.documents[0].processing.state,"indexing");assert.equal(v.documents[1].processing,null);assert.equal(h.counts().writes,0);});
test("missing processing schema is compatible, permission errors fail closed",async()=>{const h=fixture({mode:"jobsMissing"});assert.equal((await h.api.listKnowledgeDocuments()).documents[0].processing,null);await assert.rejects(fixture({mode:"jobsDenied"}).api.listKnowledgeDocuments(),/Processing status unavailable/);});
