import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { inspectOriginalPdf, MAX_ORIGINAL_PDF_BYTES } from "../lib/knowledge-original-pdf.mjs";
const bytes=s=>Buffer.from(s,"ascii");
test("PDF byte validator preserves exact bytes and computes SHA-256",()=>{
 const b=bytes("%PDF-1.7\nfixture bytes for signature validation\n%%EOF\n");
 assert.deepEqual(inspectOriginalPdf(b),{sha256:createHash("sha256").update(b).digest("hex"),size:b.length});
 assert.notEqual(inspectOriginalPdf(bytes("%PDF-1.7\nchanged fixture bytes\n%%EOF\n")).sha256,inspectOriginalPdf(b).sha256);
});
test("rejects malformed, truncated, empty and oversized original uploads",()=>{
 for(const b of [bytes(""),bytes("not a pdf but has %%EOF\n"),bytes("%PDF-1.7\ntruncated fixture"),bytes("%PDF-1.7evil\n%%EOF\n"),Buffer.alloc(MAX_ORIGINAL_PDF_BYTES+1)])
   assert.throws(()=>inspectOriginalPdf(b));
});
test("accepts PDF 2.0 and trailing whitespace",()=>{
 assert.equal(inspectOriginalPdf(bytes("%PDF-2.0\r\nfixture\r\n%%EOF\r\n ")).sha256.length,64);
});
