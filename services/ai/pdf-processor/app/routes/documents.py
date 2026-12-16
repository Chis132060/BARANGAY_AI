"""Document ingestion routes."""

from fastapi import APIRouter, File, UploadFile, Request, Depends, Header
from secrets import compare_digest
from typing import Optional

from ..config import settings
from ..errors import ServiceError
from ..ratelimit import rate_limiter
from ..schemas.document import ExtractRequest, ExtractResponse, DocumentResult, DocumentMetadata
from ..services.opendataloader import pdf_service

def require_internal_token(authorization: Optional[str] = Header(default=None)):
    expected = settings.PDF_INTERNAL_TOKEN
    if not expected:
        raise ServiceError("PROCESSOR_NOT_CONFIGURED", "Internal processor access is not configured.", 503)
    if not authorization or not compare_digest(authorization.encode(), ("Bearer " + expected).encode()):
        raise ServiceError("UNAUTHORIZED", "Internal processor authentication required.", 401)

router = APIRouter(dependencies=[Depends(require_internal_token)])


def _client_key(request: Request) -> str:
    return getattr(request.client, "host", "unknown") or "unknown"


@router.post("/documents/extract", response_model=ExtractResponse)
async def extract_document(payload: ExtractRequest, request: Request):
    """Deprecated remote extraction. Accept authorized original bytes instead."""
    raise ServiceError("REMOTE_DISABLED", "Remote URL extraction is disabled; upload original PDF bytes.", 410)


@router.post("/documents/upload", response_model=ExtractResponse)
async def upload_document(request: Request, file: UploadFile = File(...)):
    """Extract text from a directly uploaded PDF file (multipart form)."""
    rate_limiter.check(_client_key(request), settings.PDF_RATE_LIMIT_PER_MINUTE)

    content_type = (file.content_type or "").lower()
    expect_pdf = content_type in {"", "application/pdf", "application/octet-stream"}
    if not expect_pdf:
        raise ServiceError(
            "INVALID_PDF",
            "Only PDF documents are supported.",
            status_code=422,
        )

    data = bytearray()
    while chunk := await file.read(65536):
        data.extend(chunk)
        if len(data) > settings.PDF_MAX_BYTES:
            raise ServiceError(
                "PDF_TOO_LARGE",
                "The PDF exceeds the maximum allowed size.",
                status_code=413,
            )

    result = await pdf_service.extract_from_bytes(bytes(data), "markdown")

    return ExtractResponse(
        success=True,
        document=DocumentResult(title=result.get("title"), content=result["content"], format=result["format"]),
        metadata=DocumentMetadata(pages=result.get("pages"), source=result.get("source") or file.filename or None, structured=result.get("structured"), complete=result.get("complete", False)),
    )