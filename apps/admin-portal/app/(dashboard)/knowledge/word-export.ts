import JSZip from "jszip";

type KnowledgeWord = {title:string;text:string;reconstructed:boolean;description?:string|null;source_reference?:string|null};
function xml(value:string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]!));
}
function paragraph(value:string, title=false) {
  return '<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r>'+ (title?'<w:rPr><w:b/><w:sz w:val="32"/></w:rPr>':'')+'<w:t xml:space="preserve">'+xml(value)+'</w:t></w:r></w:p>';
}
export async function createKnowledgeWord(doc:KnowledgeWord):Promise<ArrayBuffer> {
  const zip=new JSZip();
  zip.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels",'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const notice=doc.reconstructed?"Reconstructed stored knowledge text — not the original signed or uploaded file. Review the source before publication.":"Export of saved extracted text — not the original file. Review the source before publication.";
  const body=[paragraph(doc.title,true),paragraph(notice),...(doc.description?[paragraph(doc.description)]:[]),...(doc.source_reference?[paragraph("Source: "+doc.source_reference)]:[]),...doc.text.split(/\r\n|\n|\r/).map(s=>paragraph(s))].join("");
  zip.file("word/document.xml",'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>');
  return zip.generateAsync({type:"arraybuffer",compression:"DEFLATE"});
}
