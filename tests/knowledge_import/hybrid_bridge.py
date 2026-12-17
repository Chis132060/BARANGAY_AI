"""Run the API's bounded canonical extractor against the HTTP PDF service."""
from pathlib import Path
from services.ingestion.original_extractor import extract_bounded_result
from services.ingestion.draft_ingestion import _chunk_document
from services.ingestion.claim_evidence import citation_label

for name,count in (("image-only",1),("mixed",2)):
    original=Path("qa-evidence",name+".pdf").read_bytes()
    result=extract_bounded_result("pdf",original)
    assert result["engine"]=="opendataloader" and result["warnings"]
    assert result["page_coverage"]==list(range(1,count+1))
    assert result["pages"] and len(result["pages"])==count
    assert "\n\n".join(result["pages"])==result["text"]
    for page,body in enumerate(result["pages"],1):
        chunk=_chunk_document(body)[0]
        label=citation_label({"document_title":name,"metadata":{"page_number":page},"content":chunk})
        assert f"p. {page} · Section {page+6}" in label,label
        if page==1:
            assert "1500 pesos" in chunk and "15 June 2025" in chunk
        else:
            assert "digital procedure" in chunk.lower()
        print(label,flush=True)
