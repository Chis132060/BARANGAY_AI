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

@pytest.mark.anyio
async def test_native_multicolumn_and_table(monkeypatch):
    monkeypatch.setenv("PDF_HYBRID_ENABLED","false")
    b=io.BytesIO()
    c=canvas.Canvas(b,pagesize=(612,792))
    c.setFont("Helvetica",12)
    for index,line in enumerate(["Left heading","First left paragraph.","Second left paragraph."]):
        c.drawString(50,730-25*index,line)
    for index,line in enumerate(["Right heading","First right paragraph.","Second right paragraph."]):
        c.drawString(330,730-25*index,line)
    c.showPage()
    for x in (60,270,470):
        c.line(x,550,x,670)
    for y in (550,590,630,670):
        c.line(60,y,470,y)
    for y,left,right in [(645,"Benefit","Amount"),(605,"Sample A","1500"),(565,"Sample B","2500")]:
        c.drawString(75,y,left)
        c.drawString(285,y,right)
    c.save()
    result=await OpenDataLoaderService().extract_from_bytes(b.getvalue(),"markdown")
    assert result["complete"] and result["pages"]==2
    text=result["content"]
    assert text.index("First left paragraph")<text.index("Second left paragraph")
    assert text.index("First right paragraph")<text.index("Second right paragraph")
    for marker in ("Sample A","1500","Sample B","2500"):
        assert marker in text
    # Actual structured table detection, not just word extraction.
    def tables(value):
        if isinstance(value,dict):
            return [value] if value.get("type")=="table" else [x for v in value.values() for x in tables(v)]
        if isinstance(value,list):
            return [x for v in value for x in tables(v)]
        return []
    assert tables(result["structured"]),"No structured table detected"
