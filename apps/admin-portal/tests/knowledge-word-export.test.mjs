import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import JSZip from "jszip";
import mammoth from "mammoth";
test("editable Word export opens as DOCX and preserves stored text without injecting XML",async()=>{
 const code=ts.transpileModule(readFileSync(new URL("../app/(dashboard)/knowledge/word-export.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:()=>JSZip});
 const data=await exports.createKnowledgeWord({title:"RA & <test>",text:"First line ₱50\nSecond line <xml> & text",reconstructed:true,source_reference:"https://example.invalid/?a=1&b=2"});
 const archive=await JSZip.loadAsync(data);
 const xml=await archive.file("word/document.xml").async("string");
 assert.match(xml,/RA &amp; &lt;test&gt;/);
 const parsed=await mammoth.extractRawText({buffer:Buffer.from(data)});
 assert.match(parsed.value,/First line ₱50/);
 assert.match(parsed.value,/Second line <xml> & text/);
 assert.match(parsed.value,/not the original signed or uploaded file/);
});
