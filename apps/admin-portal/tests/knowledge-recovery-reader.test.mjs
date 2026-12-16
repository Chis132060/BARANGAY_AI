import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import {webcrypto,createHash} from "node:crypto";
const source=fs.readFileSync(new URL("../../../supabase/functions/knowledge-legacy-reader/reader.ts",import.meta.url),"utf8");
const exports={};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,Response,Request,fetch,AbortSignal,crypto:webcrypto,TextEncoder,TextDecoder,URL,console:{warn(){}}});
const id="f2000000-0000-4000-8000-000000000099",content="Synthetic authorized policy text";
const manifest={[id]:[{i:0,h:createHash("sha256").update(content).digest("hex")}]};
function fixture({role="Super Admin",permission=true,user=true,active=true,changed=false,modern=false,missing=false}={}){
 let privileged=0;const env=n=>({SUPABASE_URL:"https://qa.invalid",SUPABASE_ANON_KEY:"test.anon.jwt",SUPABASE_SERVICE_ROLE_KEY:missing?"invalid":modern?undefined:"test.test.test",SUPABASE_PUBLISHABLE_KEYS:modern?JSON.stringify({default:"sb_publishable_fixture"}):undefined,SUPABASE_SECRET_KEYS:modern?JSON.stringify({default:"sb_secret_fixture"}):undefined}[n]);
 const http=async(url,init)=>{const p=new URL(url);let data;if(p.pathname==="/auth/v1/user")data=user?{id:"f3000000-0000-4000-8000-000000000001"}:null;else if(p.pathname.endsWith("/rpc/has_module_permission"))data=permission;else if(p.pathname.endsWith("/users"))data=[{role:{name:role}}];else if(p.pathname.endsWith("/knowledge_docs"))data=active?[{id,audience:"public",status:"active"}]:[];else if(p.pathname.endsWith("/knowledge_chunks")){privileged++;assert.equal(init.headers.Authorization,modern?undefined:"Bearer test.test.test");assert.equal(init.headers.apikey,modern?"sb_secret_fixture":"test.test.test");data=[{chunk_index:0,content:changed?"different content":content}]}else throw Error("Unexpected route");return Response.json(data)};
 const handler=exports.makeHandler(manifest,env,http);
 return {run:(body={id},auth="Bearer test.token.value")=>handler(new Request("https://qa.invalid",{method:"POST",headers:auth?{Authorization:auth}:{},body:JSON.stringify(body)})),privileged:()=>privileged};
}
test("authorized public frozen document returns actual retrieved chunks",async()=>{const f=fixture();const r=await f.run();assert.equal(r.status,200);assert.deepEqual((await r.json()).chunks,[{chunk_index:0,content}]);assert.equal(f.privileged(),1)});
test("missing token, denied permission, resident and unpublished doc fail before privileged read",async()=>{for(const [opts,status,auth] of [[{},401,null],[{permission:false},403],[{role:"Resident"},403],[{active:false},404],[{user:false},401]]){const f=fixture(opts);const r=await f.run({id},auth===null?null:undefined);assert.equal(r.status,status);assert.equal(f.privileged(),0)}});
test("nonmanifest ID and modified content are not returned",async()=>{const f=fixture();assert.equal((await f.run({id:"other"})).status,404);assert.equal(f.privileged(),0);const g=fixture({changed:true});const r=await g.run();assert.equal(r.status,409);assert.equal((await r.json()).chunks,undefined)});

test("modern named credentials use apikey only for privileged requests",async()=>{const f=fixture({modern:true});assert.equal((await f.run()).status,200);assert.equal(f.privileged(),1);});
test("invalid privileged credential fails closed",async()=>{const f=fixture({missing:true});assert.equal((await f.run()).status,503);assert.equal(f.privileged(),0);});
