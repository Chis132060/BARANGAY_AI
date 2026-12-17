import { createHash } from "node:crypto";
import { inspectOriginalPdf, MAX_ORIGINAL_PDF_BYTES } from "./knowledge-original-pdf.mjs";
export const ORIGINAL_TYPES = Object.freeze({
 pdf:"application/pdf", docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
 txt:"text/plain", md:"text/markdown", html:"text/html",
});
/** @param {string} type */
export function isOriginalType(type) {
 return Object.prototype.hasOwnProperty.call(ORIGINAL_TYPES,type);
}
/** @param {string} type */
export function originalMime(type) {
 if(!isOriginalType(type)) throw new Error("Unsupported original file format.");
 return ORIGINAL_TYPES[/** @type {keyof typeof ORIGINAL_TYPES} */(type)];
}
/** @param {string} type @param {string} filename */
export function checkOriginalName(type,filename) {
 if(!isOriginalType(type)||typeof filename!=="string"||!filename.trim()||filename.length>180||
    /[\x00-\x1f\x7f/\\]/.test(filename)||!filename.toLowerCase().endsWith("."+type))
   throw new Error("Invalid original filename or extension.");
 return filename;
}
/** @param {Buffer} b */
function checkDocx(b) {
 if(b.length<22||b.readUInt32LE(0)!==0x04034b50) throw new Error("Invalid DOCX archive.");
 let e=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--) {
  if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){e=i;break;}
 }
 if(e<0||b.readUInt16LE(e+4)!==0||b.readUInt16LE(e+6)!==0) throw new Error("Incomplete or multi-disk DOCX archive.");
 const count=b.readUInt16LE(e+10),length=b.readUInt32LE(e+12),offset=b.readUInt32LE(e+16);
 if(count<2||count>2048||count!==b.readUInt16LE(e+8)||offset+length!==e) throw new Error("Invalid DOCX directory.");
 let pos=offset,total=0; const names=new Set();
 for(let i=0;i<count;i++){
  if(pos+46>e||b.readUInt32LE(pos)!==0x02014b50) throw new Error("Invalid DOCX entry.");
  const flag=b.readUInt16LE(pos+8),method=b.readUInt16LE(pos+10),packed=b.readUInt32LE(pos+20),size=b.readUInt32LE(pos+24);
  const n=b.readUInt16LE(pos+28),extra=b.readUInt16LE(pos+30),comment=b.readUInt16LE(pos+32),local=b.readUInt32LE(pos+42);
  const next=pos+46+n+extra+comment;
  if(next>e||local+30>offset||b.readUInt32LE(local)!==0x04034b50||(flag&1)!==0||![0,8].includes(method)||packed>MAX_ORIGINAL_PDF_BYTES||size>32*1024*1024)
    throw new Error("Unsupported DOCX entry.");
  const name=b.subarray(pos+46,pos+46+n).toString("utf8");
  if(!name||names.has(name)||name.startsWith("/")||name.includes("\\")||name.split("/").includes("..")||/vbaProject|\.bin$/i.test(name))
    throw new Error("Unsafe DOCX entry.");
  names.add(name);total+=size;
  if(total>64*1024*1024) throw new Error("DOCX uncompressed size exceeds limit.");
  pos=next;
 }
 if(pos!==e||!names.has("[Content_Types].xml")||!names.has("word/document.xml")) throw new Error("DOCX is missing required document entries.");
}
/** @param {string} type @param {Uint8Array} bytes */
export function inspectOriginalFile(type,bytes) {
 const mime=originalMime(type);
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_ORIGINAL_PDF_BYTES) throw new Error("Original file must be nonempty and at most 10 MB.");
 if(type==="pdf") return {...inspectOriginalPdf(bytes),mime,text:null};
 const b=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let text=null;
 if(type==="docx") checkDocx(b);
 else {
  text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  if(!text.trim()||/[\x00-\x08\x0b\x0e-\x1f\x7f]/.test(text)) throw new Error("Invalid UTF-8 text document.");
  if(type==="html") { if(!/<(?:!doctype\s+html|html\b)/i.test(text.slice(0,4096))) throw new Error("Expected an official HTML document."); text=null; }
 }
 return {sha256:createHash("sha256").update(b).digest("hex"),size:bytes.length,mime,text};
}
