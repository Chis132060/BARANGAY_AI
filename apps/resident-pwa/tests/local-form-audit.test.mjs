import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const client=read("../components/chat/ChatInterface.tsx"),route=read("../app/api/chat/local-audit/route.ts");
test("all three direct online form paths record separate navigation after history",()=>{
  assert.equal((client.match(/then\(\(\)=>auditLocalForm\(formTitle,sessionId\)\)/g)||[]).length,3);
  assert.match(client,/JSON.stringify\(\{formTitle,sessionId:token\}\)/);
  assert.doesNotMatch(client,/auditLocalForm\(reply\.transcript/);
});
test("local navigation is authenticated, bounded, verified and not a fabricated AI response",()=>{
  assert.match(route,/auth.getUser\(\)/);
  assert.match(route,/consume_chat_rate_limit/);
  assert.match(route,/\.eq\("name",formTitle\)/);
  assert.match(route,/local-form-navigation\/no-llm/);
  assert.match(route,/no request submission is implied/);
  assert.doesNotMatch(route,/startedAt|service_role|response_text:body|query:formTitle/);
});
