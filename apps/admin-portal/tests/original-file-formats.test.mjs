import test from "node:test";
import assert from "node:assert/strict";
import {inspectOriginalFile,checkOriginalName,originalMime} from "../lib/knowledge-original-file.mjs";
import JSZip from "jszip";
test("text and Markdown originals preserve actual bytes and reject binary/invalid UTF-8",()=>{
 const b=Buffer.from("Barangay policy\n");
 assert.equal(inspectOriginalFile("txt",b).text,"Barangay policy\n");
 assert.equal(inspectOriginalFile("md",b).mime,"text/markdown");
 assert.throws(()=>inspectOriginalFile("txt",Buffer.from([0xff,0xfe])));
 assert.throws(()=>inspectOriginalFile("md",Buffer.from([0,1])));
});
test("DOCX directory requires Word content and rejects unsafe entries",async()=>{
 const zip=new JSZip();
 zip.file("[Content_Types].xml","<Types/>");zip.file("word/document.xml","<document/>");
 const bytes=await zip.generateAsync({type:"nodebuffer",compression:"DEFLATE"});
 assert.equal(inspectOriginalFile("docx",bytes).mime,originalMime("docx"));
 assert.throws(()=>inspectOriginalFile("docx",bytes.subarray(0,bytes.length-5)));
 const bad=new JSZip();bad.file("random.txt","test");
 assert.throws(()=>inspectOriginalFile("docx",Buffer.from("PK")));
 const unrelated=await bad.generateAsync({type:"nodebuffer"});
 assert.throws(()=>inspectOriginalFile("docx",unrelated));
 zip.file("word/vbaProject.bin","not executable fixture");
 assert.throws(()=>checkOriginalName("docx","../document.docx"));
 const macro=await zip.generateAsync({type:"nodebuffer"});
 assert.throws(()=>inspectOriginalFile("docx",macro));
});
test("filename, extension and format restrictions",()=>{
 assert.equal(checkOriginalName("pdf","RA 123.pdf"),"RA 123.pdf");
 assert.throws(()=>checkOriginalName("pdf","wrong.docx"));
 assert.throws(()=>checkOriginalName("txt","bad\r\n.txt"));
 assert.throws(()=>originalMime("exe"));
});
