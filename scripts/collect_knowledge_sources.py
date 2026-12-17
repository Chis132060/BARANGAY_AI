#!/usr/bin/env python3
"""Collect public official original bytes and candidate text. Never writes to a database."""
import argparse
from http.client import HTTPException
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import re
import shutil
import subprocess
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, HTTPRedirectHandler

try:
    import truststore
    truststore.inject_into_ssl()
except ImportError:
    pass

MAX_BYTES=10*1024*1024
MAX_TEXT=150000

def official_url(url):
    try:
        p=urlparse(url)
        return p.scheme=="https" and bool(p.hostname) and (p.hostname=="gov.ph" or p.hostname.endswith(".gov.ph")) and not p.username and not p.password and p.port in (None,443)
    except ValueError:
        return False

class OfficialRedirects(HTTPRedirectHandler):
    max_redirections=4
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        if not official_url(newurl):
            raise ValueError("Redirect outside official HTTPS government sources")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def fetch(url):
    if not official_url(url):
        raise ValueError("Not an official HTTPS URL")
    opener=build_opener(OfficialRedirects())
    req=Request(url,headers={"User-Agent":"BarangayAI official-source review collector/1.0","Accept":"application/pdf,text/html"})
    with opener.open(req,timeout=8) as response:
        if not official_url(response.geturl()):
            raise ValueError("Unapproved final URL")
        if int(response.headers.get("Content-Length") or 0)>MAX_BYTES:
            raise ValueError("Source exceeds file limit")
        data=response.read(MAX_BYTES+1)
        if not data or len(data)>MAX_BYTES:
            raise ValueError("Empty or oversized source")
        if data.startswith(b"%PDF-"):
            if not re.search(br"%%EOF[\x00\t\n\f\r ]*$",data[-2048:]):
                raise ValueError("Incomplete PDF")
            kind="pdf"
        elif b"<html" in data[:4096].lower() or b"<!doctype html" in data[:4096].lower():
            kind="html"
        else:
            raise ValueError("Unsupported document content")
        if kind=="html" and re.search(br"<title[^>]*>\s*(?:just a moment|access denied|captcha|request rejected|attention required|forbidden|page not found)", data[:16384], re.I):
            raise ValueError("HTML challenge or error page")
        return data,kind,response.geturl()

class CandidateText(HTMLParser):
    ignored={"script","style","head","nav","footer","noscript","svg"}
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden=[]
        self.parts=[]
    def handle_starttag(self,tag,attrs):
        if tag in self.ignored:
            self.hidden.append(tag)
        elif not self.hidden and tag in {"p","br","li","h1","h2","h3","h4","tr","div","section","article"}:
            self.parts.append("\n")
    def handle_endtag(self,tag):
        if self.hidden and tag==self.hidden[-1]:
            self.hidden.pop()
        elif not self.hidden and tag in {"p","li","h1","h2","h3","h4","tr","div","section","article"}:
            self.parts.append("\n")
    def handle_data(self,data):
        if not self.hidden:
            self.parts.append(data)
    def result(self):
        return "\n".join(line.strip() for line in "".join(self.parts).splitlines() if line.strip())

def extract(path,kind):
    if kind=="pdf":
        if not shutil.which("pdftotext"):
            return "", "PDF parser unavailable"
        run=subprocess.run(["pdftotext","-layout",str(path),"-"],capture_output=True,timeout=25,check=True)
        text=run.stdout.decode("utf-8",errors="replace").strip()
        if not text:
            return "", "No readable PDF text; scanned or unsupported pages need review/OCR"
        return text, "PDF extraction requires page-by-page completeness review"
    parser=CandidateText()
    parser.feed(path.read_bytes().decode("utf-8",errors="replace"))
    return parser.result(), "HTML extraction may contain navigation or omit non-text content; review required"

def sha(data):
    return hashlib.sha256(data).hexdigest()

def local_original(directory, key):
    files=[directory/(key+"."+kind) for kind in ("pdf","html")]
    files=[path for path in files if path.is_file() and not path.is_symlink()]
    link=directory/(key+".url")
    if len(files)!=1 or link.is_symlink() or not link.is_file() or link.stat().st_size>2048:
        raise ValueError("One original and a final source URL are required")
    url=link.read_text(encoding="utf-8").strip()
    if not official_url(url):
        raise ValueError("Official HTTPS source required")
    path=files[0]
    with path.open("rb") as stream:
        data=stream.read(MAX_BYTES+1)
    if not data or len(data)>MAX_BYTES:
        raise ValueError("Empty or oversized source")
    if path.suffix==".pdf":
        if not data.startswith(b"%PDF-") or not re.search(br"%%EOF\s*$",data[-2048:]):
            raise ValueError("Invalid or incomplete PDF")
    elif b"<html" not in data[:4096].lower():
        raise ValueError("Invalid HTML document")
    return data,path.suffix[1:],url

def collect(row,out,fetcher=fetch,local_dir=None):
    number=row["number"]
    key=re.sub(r"[^a-z0-9]+","-",number.lower()).strip("-")
    if not key:
        raise ValueError("Invalid document identity")
    record={**row,"complete_verified":False,"approved_for_import":False,"review_status":"pending"}
    if row.get("duplicate_existing"):
        return {**record,"collection_status":"known_existing_identity"}
    errors=[]
    # Prefer explicitly discovered official PDF alternatives, never manufacture PDFs.
    urls=list(dict.fromkeys([*(row.get("alternative_urls") or []),row["source_url"]]))
    act=re.fullmatch(r"RA (\d{3,5})", number)
    if act:
        # Senate Legislative Reference Bureau links to the signed act in this archive.
        # Probe over HTTPS only. Success still requires a subsequent identity review.
        urls.append(f"https://legacy.senate.gov.ph/republic_acts/ra%20{act[1]}.pdf")
    if local_dir is not None:
        urls=[row["source_url"]]
    elif row.get("acquire"):
        # No inferred archive paths in a curated manifest.
        urls=[*(row.get("alternative_urls") or []),row["source_url"]]
    for url in dict.fromkeys(urls):
        try:
            data,kind,final_url=local_original(local_dir,key) if local_dir is not None else fetcher(url)
            if kind=="html" and final_url.lower().endswith(".pdf"):
                raise ValueError("Expected PDF but received HTML")
            if kind=="html" and act:
                parser=CandidateText()
                parser.feed(data.decode("utf-8",errors="replace"))
                visible=parser.result()
                if not re.search(rf"Republic\s+Act\s+(?:No\.?\s*)?{act[1]}\b",visible,re.I) or not re.search(r"\bsec(?:tion)?\.?\s+1\b",visible,re.I):
                    raise ValueError("No matching act or opening section in HTML")
            if errors:
                record["attempts"]=errors
            name=key+"-"+sha(data)[:12]+"."+kind
            path=out/name
            path.write_bytes(data)
            record.update(source_file=name,source_sha256=sha(data),source_url=final_url,format=kind,collection_status="original_bytes_collected",
                          collected_at=datetime.now(timezone.utc).isoformat(),source_size=len(data))
            try:
                text,note=extract(path,kind)
                if text:
                    encoded=text.encode("utf-8")
                    txt=out/(key+"-"+sha(encoded)[:12]+".txt")
                    txt.write_bytes(encoded)
                    record.update(text_file=txt.name,text_sha256=sha(encoded),text_chars=len(text))
                record["extraction_note"]=note
                if len(text)>MAX_TEXT:
                    record["extraction_note"]+="; exceeds one-document ingestion limit"
            except (OSError,subprocess.SubprocessError,ValueError) as error:
                record["extraction_note"]="Extraction failed: "+type(error).__name__
            return record
        except (OSError,ValueError,HTTPException) as error:
            failure={"url":url,"error":type(error).__name__}
            if isinstance(error,HTTPError):
                failure["http_status"]=error.code
                error.close()
            elif isinstance(error,URLError):
                failure["reason"]=type(error.reason).__name__
            elif isinstance(error,ValueError):
                failure["reason"]=str(error)[:120]
            errors.append(failure)
    return {**record,"collection_status":"download_failed","attempts":errors}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidates",type=Path)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--limit",type=int,default=30)
    parser.add_argument("--local-dir",type=Path,help="Read preserved originals and .url sidecars offline")
    args=parser.parse_args()
    rows=json.loads(args.candidates.read_text(encoding="utf-8"))
    if not 1<=args.limit<=100:
        parser.error("--limit must be 1 to 100")
    args.output.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        results=list(pool.map(lambda row:collect(row,args.output,local_dir=args.local_dir),rows[:args.limit]))
    seen={}
    for result in results:
        digest=result.get("source_sha256")
        if digest:
            if digest in seen:
                result["same_bytes_as"]=seen[digest]
            seen.setdefault(digest,result["number"])
        print(json.dumps({"number":result["number"],"status":result["collection_status"]}),flush=True)
    (args.output/"collection-report.json").write_text(json.dumps(results,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"attempted":len(results),"original_bytes_collected":sum(r["collection_status"]=="original_bytes_collected" for r in results),
                      "download_failed":sum(r["collection_status"]=="download_failed" for r in results),
                      "approved":0,"imported":0}),flush=True)

if __name__=="__main__":
    main()
