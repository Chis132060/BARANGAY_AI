"""OpenDataLoader integration for PDF ingestion.

We intentionally do NOT re-implement PDF parsing ourselves. OpenDataLoader PDF
(v2.x, Apache-2.0) performs layout analysis, reading-order reconstruction,
table detection and AI-safety filtering, and writes Markdown / JSON / Text /
HTML output files. This module wraps it behind a small, testable API.

OpenDataLoader requires a JDK (Java 11+) available on the host PATH at runtime.
"""

import asyncio
import json
import ipaddress
import logging
import os
import socket
import tempfile
import uuid
import io
import signal
import sys
from urllib.parse import urlparse
from pathlib import Path
from typing import Optional
from urllib.parse import urlsplit

import httpx

from ..config import settings
from ..errors import ServiceError

logger = logging.getLogger("pdf-processor.opendataloader")

# Map our public output_format values to OpenDataLoader format values + file suffixes.
_FORMAT_SPECS = {
    "markdown": {"cli_format": "markdown", "suffix": ".md"},
    "json": {"cli_format": "json", "suffix": ".json"},
    "text": {"cli_format": "text", "suffix": ".txt"},
    "html": {"cli_format": "html", "suffix": ".html"},
}

_PDF_MAGIC = b"%PDF-"


class OpenDataLoaderService:
    def __init__(self):
        self._gate = asyncio.Semaphore(1)

    def is_pdf(self, data: bytes) -> bool:
        """Sniff the first bytes of the payload for the PDF magic marker."""
        return data[: len(_PDF_MAGIC)].startswith(_PDF_MAGIC)

    async def download_pdf(self, url: str) -> bytes:
        """Download a remote PDF with size and timeout guards."""
        parsed = urlsplit(url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
            raise ServiceError("INVALID_URL", "A valid public HTTP(S) URL is required.", status_code=422)
        try:
            addresses = await asyncio.get_running_loop().getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
        except (OSError, socket.gaierror) as exc:
            raise ServiceError("DOWNLOAD_FAILED", "Could not resolve the file host.", status_code=422) from exc
        if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global for item in addresses):
            raise ServiceError("INVALID_URL", "Private or reserved network addresses are not allowed.", status_code=422)
        timeout = httpx.Timeout(settings.PDF_DOWNLOAD_TIMEOUT_SECONDS)
        try:
            # Do not follow redirects: each hop would otherwise bypass the host check above.
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
                async with client.stream("GET", url) as resp:
                    if 300 <= resp.status_code < 400:
                        raise ServiceError("INVALID_URL", "Redirects are not allowed for document downloads.", status_code=422)
                    resp.raise_for_status()
                    content_length = resp.headers.get("content-length")
                    if content_length and int(content_length) > settings.PDF_MAX_BYTES:
                        raise ServiceError(
                            "PDF_TOO_LARGE",
                            "The PDF exceeds the maximum allowed size.",
                            status_code=413,
                        )
                    chunks = []
                    size = 0
                    async for chunk in resp.aiter_bytes(chunk_size=65536):
                        size += len(chunk)
                        if size > settings.PDF_MAX_BYTES:
                            raise ServiceError(
                                "PDF_TOO_LARGE",
                                "The PDF exceeds the maximum allowed size.",
                                status_code=413,
                            )
                        chunks.append(chunk)
        except ServiceError:
            raise
        except httpx.HTTPStatusError as exc:
            raise ServiceError("DOWNLOAD_FAILED", "The remote host could not provide the requested document.", status_code=502) from exc
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            logger.warning("download_failed url=%s", url)
            raise ServiceError(
                "DOWNLOAD_FAILED",
                "Could not download the file from the provided URL.",
                status_code=502,
            ) from exc

        data = b"".join(chunks)

        if not data:
            raise ServiceError("EMPTY_DOCUMENT", "The downloaded file is empty.", status_code=400)
        if not self.is_pdf(data):
            raise ServiceError(
                "INVALID_PDF", "The downloaded file is not a valid PDF.", status_code=422
            )
        return data

    def _extract_content(self, data: bytes, output_format: str) -> dict:
        """Run OpenDataLoader on in-memory bytes and return parsed results.

        Returns {"content": str, "format": str, "pages": Optional[int]}.
        """
        output_format = (output_format or "").strip().lower()
        if output_format not in _FORMAT_SPECS:
            raise ServiceError(
                "INVALID_FORMAT",
                f"Unsupported output format '{output_format}'. "
                f"Allowed: {', '.join(sorted(_FORMAT_SPECS))}",
                status_code=422,
            )
        spec = _FORMAT_SPECS[output_format]
        primary_suffix = spec["suffix"]

        # Always ask for JSON alongside the primary format when possible so we can
        # report a page count. OpenDataLoader parses the file once and emits all
        # requested formats together, so this is effectively free.
        requested = ["json", output_format] if output_format != "json" else ["json"]
        cli_format = ",".join(_FORMAT_SPECS[f]["cli_format"] for f in requested)

        try:
            import opendataloader_pdf  # noqa: PLC0415
        except ImportError as exc:
            raise ServiceError(
                "EXTRACTOR_UNAVAILABLE",
                "The PDF extraction library is not installed in this environment.",
                status_code=503,
            ) from exc

        tmp_dir = None
        try:
            tmp_dir = tempfile.TemporaryDirectory(prefix="barangay-pdf-")
            tmp_path = Path(tmp_dir.name)
            pdf_path = tmp_path / f"{uuid.uuid4().hex}.pdf"
            pdf_path.write_bytes(data)

            # Validate structure before starting Java or hybrid extraction.
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(data), strict=True)
            if reader.is_encrypted or not 1 <= len(reader.pages) <= 200:
                raise ServiceError("INVALID_PDF", "Encrypted or unsupported page count.", 422)
            root=reader.trailer["/Root"]
            names=root.get("/Names")
            if "/OpenAction" in root or "/AA" in root or (names and ("/JavaScript" in names.get_object() or "/EmbeddedFiles" in names.get_object())) or any("/AA" in p for p in reader.pages):
                raise ServiceError("INVALID_PDF", "Active PDF actions or embedded files require review.", 422)
            kwargs = {
                "input_path": [str(pdf_path)],
                "output_dir": str(tmp_path),
                "format": cli_format,
                "use_struct_tree": False,
            }
            # Keep default content safety filters and explicit sensitive-data
            # sanitization. Unsupported options fail closed, never retry unsanitized.
            kwargs.update(image_output="off", threads="1")
            if settings.PDF_HYBRID_ENABLED:
                endpoint = urlparse(settings.PDF_HYBRID_URL)
                if endpoint.scheme != "http" or endpoint.hostname not in {"127.0.0.1", "localhost", "::1"} or endpoint.username or endpoint.password:
                    raise ServiceError("INVALID_HYBRID_CONFIG", "Hybrid backend must be local.", 503)
                kwargs.update(hybrid="docling-fast", hybrid_mode="auto", hybrid_url=settings.PDF_HYBRID_URL, hybrid_timeout="120000", hybrid_fallback=False)
            opendataloader_pdf.convert(**kwargs, sanitize=True)

            # Primary output file: <pdf_stem><suffix>
            outputs = list(tmp_path.glob(f"*.{primary_suffix.lstrip('.')}"))
            outputs += list(tmp_path.glob(f"*.{primary_suffix.lstrip('.').lower().replace('md','markdown')}"))
            if not outputs:
                raise ServiceError(
                    "EXTRACTION_FAILED",
                    "OpenDataLoader did not produce any output for this document.",
                    status_code=502,
                )

            content = outputs[0].read_text(encoding="utf-8").strip()
            if not content:
                raise ServiceError(
                    "EMPTY_DOCUMENT",
                    "The document appears to contain no extractable text.",
                    status_code=422,
                )

            # Count physical pages independently. A highest extracted page number
            # alone cannot prove coverage. Missing pages remain review-required.
            physical = len(reader.pages)
            json_path = pdf_path.with_suffix(".json")
            structured = json.loads(json_path.read_text(encoding="utf-8"))
            covered = self._page_numbers(structured)
            complete = covered == set(range(1, physical + 1))
            return {"content": content, "format": output_format, "pages": physical,
                    "structured": structured, "complete": complete}
        except ServiceError:
            raise
        except Exception as exc:
            logger.warning("extraction_failed type=%s", type(exc).__name__)
            raise ServiceError(
                "EXTRACTION_FAILED",
                "The PDF could not be extracted. The file may be corrupted or unsupported.",
                status_code=502,
            ) from exc
        finally:
            if tmp_dir is not None:
                tmp_dir.cleanup()

    def _read_page_count(self, output_dir: Path) -> Optional[int]:
        """Derive the page count from OpenDataLoader's JSON element output."""
        json_files = list(output_dir.glob("*.json"))
        if not json_files:
            return None
        try:
            with json_files[0].open(encoding="utf-8") as fh:
                payload = json.load(fh)
            return self._max_page(payload)
        except (ValueError, OSError):
            return None

    def _page_numbers(self, node) -> set[int]:
        pages = set()

        def walk(value) -> None:
            if isinstance(value, dict):
                page = value.get("page number") or value.get("page_number")
                if isinstance(page, int) and page > 0:
                    pages.add(page)
                for v in value.values():
                    walk(v)
            elif isinstance(value, list):
                for v in value:
                    walk(v)

        walk(node)
        return pages

    def _max_page(self, node) -> Optional[int]:
        pages = self._page_numbers(node)
        return max(pages) if pages else None

    async def extract_from_url(self, file_url: str, output_format: str) -> dict:
        raise ServiceError("REMOTE_DISABLED", "Remote extraction is disabled; upload original bytes.", 410)

    async def extract_from_bytes(self, data: bytes, output_format: str) -> dict:
        if not data:
            raise ServiceError("EMPTY_DOCUMENT", "The uploaded file is empty.", status_code=400)
        if len(data) > settings.PDF_MAX_BYTES:
            raise ServiceError("PDF_TOO_LARGE", "PDF exceeds the file limit.", 413)
        if not self.is_pdf(data):
            raise ServiceError("INVALID_PDF", "The uploaded file is not a valid PDF.", status_code=422)
        return await self._run_extract(data, output_format, source=None)

    def _worker_command(self, source, target, fmt):
        return [sys.executable,"-m","app.services.opendataloader","--worker",str(source),str(target),fmt]

    async def _execute_worker(self, data, output_format):
        """Bound the native process and its Java descendants, not merely the wait."""
        with tempfile.TemporaryDirectory(prefix="barangay-pdf-job-") as temp:
            source=Path(temp)/"input.pdf"
            target=Path(temp)/"result.json"
            source.write_bytes(data)
            env={k:v for k,v in os.environ.items() if k in {"PATH","JAVA_HOME","HOME","TMPDIR","TEMP","TMP","SYSTEMROOT","WINDIR","LANG","LC_ALL","PYTHONPATH","PDF_MAX_BYTES","PDF_HYBRID_ENABLED","PDF_HYBRID_URL"}}
            env["JAVA_TOOL_OPTIONS"]="-Xmx512m -XX:MaxMetaspaceSize=192m -XX:ActiveProcessorCount=2"
            proc=await asyncio.create_subprocess_exec(*self._worker_command(source,target,output_format),
                stdout=asyncio.subprocess.DEVNULL,stderr=asyncio.subprocess.DEVNULL,
                env=env,**({"start_new_session":True} if os.name=="posix" else {}))
            try:
                await asyncio.wait_for(proc.wait(),timeout=settings.PDF_EXTRACTION_TIMEOUT_SECONDS)
            except (asyncio.TimeoutError,asyncio.CancelledError) as exc:
                if proc.returncode is None:
                    try:
                        if os.name=="posix":
                            os.killpg(proc.pid,signal.SIGKILL)
                        else:
                            proc.kill()
                    except ProcessLookupError:
                        pass
                    await proc.wait()
                if isinstance(exc,asyncio.CancelledError):
                    raise
                raise ServiceError("EXTRACTION_TIMEOUT","The document took too long to process.",504) from exc
            if proc.returncode!=0 or not target.is_file() or target.stat().st_size>16*1024*1024:
                raise ServiceError("EXTRACTION_FAILED","The extraction worker failed or exceeded its output limit.",502)
            result=json.loads(target.read_text(encoding="utf-8"))
            if "error" in result:
                err=result["error"]
                raise ServiceError(err["code"],err["message"],err["status"])
            return result["result"]

    async def _run_extract(self, data: bytes, output_format: str, source: Optional[str]) -> dict:
        if self._gate.locked():
            raise ServiceError("PROCESSOR_BUSY","Another document is being processed. Retry later.",429)
        async with self._gate:
            result=await self._execute_worker(data,output_format)
        result["title"]=os.path.basename(source).rsplit(".",1)[0] if source else None
        result["source"]=source
        return result


pdf_service = OpenDataLoaderService()



def _worker_main():
    if len(sys.argv)!=5 or sys.argv[1]!="--worker":
        return 2
    if sys.platform.startswith("linux"):
        import resource
        resource.setrlimit(resource.RLIMIT_CPU,(120,120))
        resource.setrlimit(resource.RLIMIT_FSIZE,(16*1024*1024,16*1024*1024))
    source,target=Path(sys.argv[2]),Path(sys.argv[3])
    try:
        if source.stat().st_size>settings.PDF_MAX_BYTES:
            raise ServiceError("PDF_TOO_LARGE","PDF exceeds the file limit.",413)
        result=pdf_service._extract_content(source.read_bytes(),sys.argv[4])
        payload={"result":result}
    except ServiceError as error:
        payload={"error":{"code":error.code,"message":error.message,"status":error.status_code}}
    except Exception:
        payload={"error":{"code":"EXTRACTION_FAILED","message":"Document extraction failed.","status":502}}
    target.write_text(json.dumps(payload,ensure_ascii=False),encoding="utf-8")
    return 0

if __name__=="__main__":
    raise SystemExit(_worker_main())
