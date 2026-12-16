"""Real native Java extraction fixtures. No government or resident records."""
import io
import sys
import pytest
from reportlab.pdfgen import canvas
from app.services.opendataloader import OpenDataLoaderService
from app.config import settings
from app.errors import ServiceError

def digital_pdf():
    b=io.BytesIO()
    c=canvas.Canvas(b,pagesize=(612,792))
    c.setFont("Helvetica",14)
    c.drawString(60,740,"Official test fixture, first page")
    c.drawString(60,710,"Section 1. Sample eligibility.")
    c.showPage()
    c.drawString(60,740,"Second page, separate provision.")
    c.drawString(60,710,"Section 2. Sample procedure.")
    c.save()
    return b.getvalue()

@pytest.mark.anyio
async def test_native_java_two_page_extraction(monkeypatch):
    monkeypatch.setenv("PDF_HYBRID_ENABLED","false")
    result=await OpenDataLoaderService().extract_from_bytes(digital_pdf(),"markdown")
    assert result["pages"]==2
    assert result["complete"] is True
    assert "Sample eligibility" in result["content"]
    assert "Sample procedure" in result["content"]
    assert result["structured"]

@pytest.mark.anyio
async def test_worker_timeout_terminates_process(monkeypatch):
    svc=OpenDataLoaderService()
    monkeypatch.setattr(settings,"PDF_EXTRACTION_TIMEOUT_SECONDS",0.05)
    monkeypatch.setattr(svc,"_worker_command",lambda *a:[sys.executable,"-c","import time; time.sleep(10)"])
    with pytest.raises(ServiceError) as info:
        await svc.extract_from_bytes(digital_pdf(),"markdown")
    assert info.value.code=="EXTRACTION_TIMEOUT"
