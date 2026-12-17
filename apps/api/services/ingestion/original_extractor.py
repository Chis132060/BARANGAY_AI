"""Bounded original-file extraction. Original bytes are never replaced."""
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

MAX_BYTES=10*1024*1024
MAX_TEXT=150000
TYPES={"pdf","docx","txt","md","html"}
WORD="{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

def clean(text):
    result=text.strip()
    if not result or len(result)>MAX_TEXT or "\x00" in result:
        raise ValueError("Empty, binary, or oversized extracted text.")
    return result

def parse_docx(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries=archive.infolist()
        if len(entries)>2048 or sum(e.file_size for e in entries)>64*1024*1024:
            raise ValueError("DOCX expansion limit exceeded.")
        names=set()
        for e in entries:
            name=e.filename
            if name in names or name.startswith("/") or "\\" in name or ".." in name.split("/") or e.flag_bits&1 or e.file_size>32*1024*1024 or re.search(r"vbaProject|\.bin$",name,re.I):
                raise ValueError("Unsafe DOCX entry.")
            names.add(name)
        if not {"[Content_Types].xml","word/document.xml"}<=names:
            raise ValueError("Missing Word document parts.")
        parts=["word/document.xml"]+sorted(n for n in names if re.fullmatch(r"word/(?:header\d+|footer\d+|footnotes|endnotes)\.xml",n))
        output=[]
        for name in parts:
            xml=archive.read(name)
            if re.search(br"<!\s*(?:DOCTYPE|ENTITY)",xml,re.I):
                raise ValueError("External or custom XML entities are not allowed.")
            root=ET.fromstring(xml)
            for p in root.iter(WORD+"p"):
                words=[]
                for node in p.iter():
                    if node.tag==WORD+"t":
                        words.append(node.text or "")
                    elif node.tag in (WORD+"tab",WORD+"br",WORD+"cr"):
                        words.append(" ")
                output.append("".join(words))
        return clean("\n".join(output))

def validate_pdf_structure(data):
    from pypdf import PdfReader
    if not re.match(br"%PDF-(?:1\.[0-7]|2\.0)[\r\n]",data) or not re.search(br"%%EOF[\x00\t\n\f\r ]*$",data[-2048:]):
        raise ValueError("Invalid or incomplete PDF.")
    reader=PdfReader(io.BytesIO(data),strict=True)
    if reader.is_encrypted or not 1<=len(reader.pages)<=200:
        raise ValueError("Encrypted, empty or oversized-page-count PDF.")
    root=reader.trailer["/Root"]
    names=root.get("/Names")
    if "/OpenAction" in root or "/AA" in root or (names and ("/JavaScript" in names.get_object() or "/EmbeddedFiles" in names.get_object())):
        raise ValueError("PDF contains active actions or embedded content; review required.")
    for page in reader.pages:
        if "/AA" in page:
            raise ValueError("PDF page has active actions; review required.")
    return reader

def parse_pdf_pages(data):
    reader=validate_pdf_structure(data)
    pages=[]
    for page in reader.pages:
        text=(page.extract_text() or "").strip()
        if not text:
            raise ValueError("PDF has a page without readable text; OCR or manual completeness review required.")
        pages.append(text)
        if sum(len(p) for p in pages)>MAX_TEXT:
            raise ValueError("Extracted text exceeds ingestion limit.")
    return pages

def parse_pdf(data):
    return clean("\n\n".join(parse_pdf_pages(data)))

def aligned_pages(text, structured, count):
    """Only attribute Markdown to pages when the entire body matches in order."""
    if count == 1:
        return [text]
    if not isinstance(structured,dict) or not isinstance(structured.get("kids"),list):
        return None
    pages = [[] for _ in range(count)]
    previous = 1
    for item in structured["kids"]:
        if not isinstance(item,dict):
            return None
        number = item.get("page number",item.get("page_number"))
        if type(number) is not int or not previous <= number <= count:
            return None
        previous = number
        content = item.get("content")
        if not isinstance(content,str) or not content.strip():
            return None
        pages[number-1].append(content.strip())
    if not all(pages):
        return None
    joined = ["\n\n".join(items) for items in pages]
    return joined if "\n\n".join(joined) == text else None

def parse_advanced_pdf(data, structured_result=False):
    """Optional existing processor, using stored bytes, never arbitrary source URLs."""
    import httpx
    from urllib.parse import urlparse
    endpoint=os.environ.get("PDF_PROCESSOR_URL","").rstrip("/")
    token=os.environ.get("PDF_INTERNAL_TOKEN","")
    parsed=urlparse(endpoint)
    if not token or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment or (parsed.scheme!="https" and not (parsed.scheme=="http" and (parsed.hostname in {"localhost","127.0.0.1","::1"} or parsed.hostname.endswith(".railway.internal")))):
        raise ValueError("Internal PDF processor configuration invalid.")
    # pypdf validates structure and physical page count without rejecting scans.
    reader=validate_pdf_structure(data)
    with httpx.Client(timeout=160.0,follow_redirects=False,trust_env=False) as client:
        response=client.post(endpoint+"/api/v1/documents/upload",headers={"Authorization":"Bearer "+token},
            files={"file":("original.pdf",data,"application/pdf")})
        response.raise_for_status()
        result=response.json()
    metadata=result.get("metadata",{})
    if result.get("success") is not True or metadata.get("complete") is not True or metadata.get("pages")!=len(reader.pages) or not metadata.get("structured"):
        raise ValueError("Advanced extraction incomplete; review required.")
    text=clean(result["document"]["content"])
    if structured_result:
        pages = aligned_pages(text,metadata["structured"],len(reader.pages))
        return {"text":text,"pages":pages,"engine":"opendataloader","physical_pages":len(reader.pages),"structured":metadata["structured"],"page_coverage":list(range(1,len(reader.pages)+1)),"warnings":["Page coverage is not a guarantee of OCR or content fidelity."]}
    return text

def parse_html(data):
    """Extract passive text from an official HTML original; no execution or network."""
    from html.parser import HTMLParser
    raw=data.decode("utf-8-sig",errors="strict")
    if not re.search(r"<(?:!doctype\s+html|html\b)",raw[:4096],re.I):
        raise ValueError("Expected official HTML document.")
    class Parser(HTMLParser):
        ignored={"head","script","style","nav","footer","noscript","svg","iframe","template"}
        blocks={"p","br","li","h1","h2","h3","h4","h5","h6","tr","td","th","div","section","article"}
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.hidden=[]
            self.parts=[]
        def handle_starttag(self,tag,attrs):
            if tag in self.ignored:
                self.hidden.append(tag)
            elif not self.hidden and tag in self.blocks:
                self.parts.append("\n")
        def handle_endtag(self,tag):
            if self.hidden and tag==self.hidden[-1]:
                self.hidden.pop()
            elif not self.hidden and tag in self.blocks:
                self.parts.append("\n")
        def handle_data(self,value):
            if not self.hidden:
                self.parts.append(value)
    parser=Parser()
    parser.feed(raw)
    parser.close()
    return clean("\n".join(line.strip() for line in "".join(parser.parts).splitlines() if line.strip()))

def parse_original(kind,data):
    if kind not in TYPES or not data or len(data)>MAX_BYTES:
        raise ValueError("Unsupported or oversized original.")
    if kind=="pdf":
        if os.environ.get("PDF_PROCESSOR_URL"):
            return parse_advanced_pdf(data)
        return parse_pdf(data)
    if kind=="docx":
        return parse_docx(data)
    if kind=="html":
        return parse_html(data)
    text=data.decode("utf-8-sig",errors="strict")
    if re.search(r"[\x00-\x08\x0b\x0e-\x1f\x7f]",text):
        raise ValueError("Binary text content.")
    return clean(text)

def parse_original_result(kind,data):
    if kind not in TYPES or not data or len(data)>MAX_BYTES:
        raise ValueError("Unsupported or oversized original.")
    if kind=="pdf":
        if os.environ.get("PDF_PROCESSOR_URL"):
            return parse_advanced_pdf(data,structured_result=True)
        pages=parse_pdf_pages(data)
        return {"text":clean("\n\n".join(pages)),"engine":"pypdf","physical_pages":len(pages),"pages":pages,"page_coverage":list(range(1,len(pages)+1)),"warnings":[]}
    return {"text":parse_original(kind,data),"engine":{"docx":"docx-xml","html":"html-parser","txt":"utf8","md":"utf8"}[kind],"warnings":[]}

def extract_bounded_result(kind,data):
    if kind not in TYPES or not data or len(data)>MAX_BYTES:
        raise ValueError("Unsupported or oversized original.")
    try:
        result=subprocess.run([sys.executable,str(Path(__file__).resolve()),kind],input=data,
            stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=175 if kind=="pdf" and os.environ.get("PDF_PROCESSOR_URL") else 20,
            env={"PATH":os.defpath,"PYTHONIOENCODING":"utf-8",**{name:os.environ[name] for name in ("PDF_PROCESSOR_URL","PDF_INTERNAL_TOKEN") if name in os.environ}},check=False)
        if result.returncode!=0:
            raise ValueError("Original extraction failed or requires OCR/security review.")
        output=json.loads(result.stdout.decode("utf-8"))
        output["text"]=clean(output["text"])
        return output
    except subprocess.TimeoutExpired as error:
        raise ValueError("Original extraction exceeded time limit.") from error

def extract_bounded(kind,data):
    return extract_bounded_result(kind,data)["text"]

def canonical_result_for_draft(db,doc,request_text,claimed_hash=None):
    """Legacy rows without a stored original retain the old text-draft path."""
    kind=doc.get("source_type")
    if kind not in TYPES:
        if claimed_hash:
            raise ValueError("Original checksum is not applicable to this document type.")
        return {"text":clean(request_text),"engine":"legacy_text"}
    try:
        result=db.table("knowledge_original_files").select("sha256,size_bytes").eq("doc_id",doc["id"]).maybe_single().execute()
    except Exception as error:
        # Allow the previous schema only when no caller claims a stored original.
        if not claimed_hash and not doc.get("original_required") and getattr(error,"code",None) in {"42P01","PGRST205"}:
            return {"text":clean(request_text),"engine":"legacy_text"}
        raise
    metadata=result.data if result else None
    if not metadata:
        if claimed_hash or doc.get("original_required"):
            raise ValueError("Original checksum metadata missing.")
        return {"text":clean(request_text),"engine":"legacy_text"}
    data=db.storage.from_("knowledge-originals").download(doc["id"]+"/original."+kind)
    actual=hashlib.sha256(data).hexdigest()
    if actual!=metadata["sha256"] or len(data)!=metadata["size_bytes"] or (claimed_hash and claimed_hash!=actual):
        raise ValueError("Stored original checksum or size mismatch.")
    result=extract_bounded_result(kind,data)
    result["original_sha256"]=actual
    result["text_sha256"]=hashlib.sha256(result["text"].encode("utf-8")).hexdigest()
    return result

def canonical_text_for_draft(db,doc,request_text,claimed_hash=None):
    return canonical_result_for_draft(db,doc,request_text,claimed_hash)["text"]

def worker():
    try:
        if sys.platform.startswith("linux"):
            import resource
            resource.setrlimit(resource.RLIMIT_CPU,(12,12))
            resource.setrlimit(resource.RLIMIT_AS,(256*1024*1024,256*1024*1024))
        data=sys.stdin.buffer.read(MAX_BYTES+1)
        result=parse_original_result(sys.argv[1],data)
        sys.stdout.buffer.write(json.dumps(result,ensure_ascii=False).encode("utf-8"))
        return 0
    except Exception:
        return 1

if __name__=="__main__":
    raise SystemExit(worker())
