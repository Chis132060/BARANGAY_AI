import assert from "node:assert/strict";
import {readdirSync, existsSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {performance} from "node:perf_hooks";
import {chromium,firefox} from "playwright";

const root=fileURLToPath(new URL("../app/(dashboard)/",import.meta.url));
function discover(dir, parts=[]) {
  const routes=existsSync(join(dir,"page.tsx")) ? ["/"+parts.join("/")] : [];
  for (const item of readdirSync(dir,{withFileTypes:true})) {
    if(item.isDirectory() && !item.name.startsWith("[") && !item.name.startsWith("_"))
      routes.push(...discover(join(dir,item.name),item.name.startsWith("(")?parts:[...parts,item.name]));
  }
  return routes;
}
const routes=discover(root).sort();
assert.equal(routes.length,36,"Update explicit QA inventory when routes change");
const base=new URL(process.env.BARANGAY_QA_BASE_URL||"http://localhost:5174");
const authenticated=Boolean(process.env.BARANGAY_QA_AUTH_STATE);
// Never run automated anonymous negative tests against a remote production host.
if(!authenticated) assert.ok(["localhost","127.0.0.1"].includes(base.hostname),"Anonymous gate tests require local server.");
const outcomes=[];
for(const [engine,browserType,viewport] of [["chromium",chromium,{width:1366,height:768}],["firefox",firefox,{width:390,height:844}]]) {
 const browser=await browserType.launch();
 try {
  const context=await browser.newContext({viewport,...(authenticated?{storageState:process.env.BARANGAY_QA_AUTH_STATE}:{})});
  
  for(const path of routes) {
   const page=await context.newPage();
   const errors=[];
   page.on("pageerror",error=>errors.push(error.name));
   const start=performance.now();
   try {
    const response=await page.goto(new URL(path,base).href,{waitUntil:"domcontentloaded",timeout:15000});
    assert.ok(response && (response.ok() || response.status()===304),"Navigation failed");
    if(authenticated) {
      assert.equal(new URL(page.url()).pathname,path,"Unexpected redirect");
      await page.locator("main").waitFor({state:"visible",timeout:10000});
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
      assert.equal(overflow,false,"Horizontal document overflow");
    } else {
      assert.equal(new URL(page.url()).pathname,"/login","Protected route did not redirect");
      await page.locator("input[type=password]").first().waitFor({state:"visible",timeout:10000});
    }
    assert.equal(errors.length,0,"Uncaught browser error");
    outcomes.push({engine,path,mode:authenticated?"authenticated-read-only":"anonymous-access-gate",ms:Math.round(performance.now()-start),status:"pass"});
   } catch(error) {
    outcomes.push({engine,path,mode:authenticated?"authenticated-read-only":"anonymous-access-gate",status:"fail",error:error.name,detail:String(error.message).slice(0,240)});
   }
   await page.close();
   console.log(JSON.stringify(outcomes.at(-1)));
  }
  if(!authenticated) {
   const response=await context.request.get(new URL("/api/documents/knowledge-original?id=00000000-0000-0000-0000-000000000000",base).href);
   assert.ok([401,403].includes(response.status()),"Anonymous original PDF access must be denied");
  }
  await context.close();
 } finally {await browser.close();}
}
const failed=outcomes.filter(x=>x.status==="fail");
console.log(JSON.stringify({mode:authenticated?"authenticated-read-only":"anonymous-access-gate",passed:outcomes.length-failed.length,failed:failed.length,routeCount:routes.length,engines:2}));
assert.equal(failed.length,0,"One or more route checks failed; see per-route evidence.");
