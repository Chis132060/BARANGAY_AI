"""Actual hybrid extraction test, executed explicitly with a local OCR backend."""
import asyncio
import io
import json
import os
import resource
import psutil
import re
from pathlib import Path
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
    draw.text((120,460),"Effective 15 June 2025.",fill="black",font=font)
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
    server=psutil.Process(int(os.environ["HYBRID_PID"]))
    for mixed in (False,True):
        data=fixture(mixed)
        reader=PdfReader(io.BytesIO(data))
        assert not reader.pages[0].extract_text().strip()
        name="mixed" if mixed else "image-only"
        Path("qa-evidence",name+".pdf").write_bytes(data)
        before=resource.getrusage(resource.RUSAGE_CHILDREN)
        cpu=server.cpu_times()
        start=time.monotonic()
        result=await processor.extract_from_bytes(data,"markdown")
        elapsed=time.monotonic()-start
        after=resource.getrusage(resource.RUSAGE_CHILDREN)
        end=server.cpu_times()
        backend_cpu=sum(end[:4])-sum(cpu[:4])
        worker_cpu=after.ru_utime+after.ru_stime-before.ru_utime-before.ru_stime
        peak=int(re.search(r"VmHWM:\s+(\d+)",Path(f"/proc/{server.pid}/status").read_text())[1])
        Path("qa-evidence",name+".json").write_text(json.dumps(result,ensure_ascii=False))
        assert result["complete"] is True and result["pages"]==len(reader.pages),result
        text=" ".join(result["content"].lower().split())
        for marker in ("section 7","eligibility","1500 pesos","residente ng barangay","15 june 2025"):
            assert marker in text,(marker,text)
        if mixed:
            assert "section 8" in text and "digital procedure" in text and "sample form" in text,text
        print(json.dumps({
            "fixture":name,"physical_pages":len(reader.pages),
            "covered":sorted(processor._page_numbers(result["structured"])),
            "elapsed_seconds":round(elapsed,3),
            "backend_cpu_seconds":round(backend_cpu,3),
            "worker_cpu_seconds":round(worker_cpu,3),
            "server_high_water_rss_kib":peak,
            "child_high_water_rss_kib":after.ru_maxrss,
            "status":"passed"
        }),flush=True)

if __name__=="__main__":
    asyncio.run(main())
