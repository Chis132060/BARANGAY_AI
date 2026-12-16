"""Actual hybrid extraction test, executed explicitly with a local OCR backend."""
import asyncio
import io
import json
import os
import resource
import time
from PIL import Image,ImageDraw,ImageFont
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from pypdf import PdfReader
from app.services.opendataloader import OpenDataLoaderService

def fixture(mixed=False):
    output=io.BytesIO()
    pdf=canvas.Canvas(output,pagesize=(612,792))
    image=Image.new("RGB",(1836,2376),"white")
    draw=ImageDraw.Draw(image)
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",48)
    draw.text((120,160),"Section 7. Eligibility",fill="black",font=font)
    draw.text((120,260),"Sample benefit: 1500 pesos.",fill="black",font=font)
    draw.text((120,360),"Para sa residente ng barangay.",fill="black",font=font)
    pdf.drawImage(ImageReader(image),0,0,width=612,height=792)
    if mixed:
        pdf.showPage()
        pdf.setFont("Helvetica",16)
        pdf.drawString(60,740,"Section 8. Digital procedure")
        pdf.drawString(60,700,"Submit the sample form.")
    pdf.save()
    return output.getvalue()

async def main():
    assert os.environ.get("PDF_HYBRID_ENABLED")=="true"
    processor=OpenDataLoaderService()
    for mixed in (False,True):
        data=fixture(mixed)
        reader=PdfReader(io.BytesIO(data))
        assert not reader.pages[0].extract_text().strip()
        start=time.monotonic()
        result=await processor.extract_from_bytes(data,"markdown")
        elapsed=time.monotonic()-start
        assert result["complete"] is True and result["pages"]==len(reader.pages),result
        text=" ".join(result["content"].lower().split())
        for marker in ("eligibility","1500","barangay"):
            assert marker in text,(marker,text)
        if mixed:
            assert "digital procedure" in text,text
        print(json.dumps({"fixture":"mixed" if mixed else "image-only","physical_pages":len(reader.pages),"covered":result["pages"],"elapsed_seconds":round(elapsed,3),"child_peak_rss_kib":resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss,"status":"passed"}),flush=True)

if __name__=="__main__":
    asyncio.run(main())
