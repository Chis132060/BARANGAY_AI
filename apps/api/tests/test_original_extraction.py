import io
import unittest
import zipfile
from services.ingestion.original_extractor import parse_original, extract_bounded, extract_bounded_result, canonical_text_for_draft

def docx(xml):
    b=io.BytesIO()
    with zipfile.ZipFile(b,"w",compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml","<Types/>")
        archive.writestr("word/document.xml",xml)
    return b.getvalue()

def fixture_pdf(blank=False):
    from pypdf import PdfWriter
    from pypdf.generic import DictionaryObject,NameObject,DecodedStreamObject
    writer=PdfWriter()
    page=writer.add_blank_page(width=300,height=200)
    if not blank:
        font=DictionaryObject({NameObject("/Type"):NameObject("/Font"),NameObject("/Subtype"):NameObject("/Type1"),NameObject("/BaseFont"):NameObject("/Helvetica")})
        page[NameObject("/Resources")]=DictionaryObject({NameObject("/Font"):DictionaryObject({NameObject("/F1"):font})})
        stream=DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 30 150 Td (Official test fixture) Tj ET")
        page[NameObject("/Contents")]=writer._add_object(stream)
    data=io.BytesIO()
    writer.write(data)
    return data.getvalue()

class OriginalExtractionTests(unittest.TestCase):
    def test_text_and_docx(self):
        self.assertEqual(extract_bounded("txt",b"Verified fixture\n"),"Verified fixture")
        xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Official fixture</w:t></w:r></w:p></w:body></w:document>'
        self.assertEqual(parse_original("docx",docx(xml)),"Official fixture")
        with self.assertRaises(ValueError):
            parse_original("docx",docx('<!DOCTYPE a [<!ENTITY b "bad">]><a/>'))
    def test_pdf_text_and_scanned_or_blank_page(self):
        self.assertIn("Official test fixture",extract_bounded("pdf",fixture_pdf()))
        with self.assertRaises(ValueError):
            extract_bounded("pdf",fixture_pdf(blank=True))
    def test_canonical_original_not_untrusted_client_text(self):
        import hashlib
        from types import SimpleNamespace
        original=b"Original fixture"
        meta={"sha256":hashlib.sha256(original).hexdigest(),"size_bytes":len(original)}
        class DB:
            def table(self,_): return self
            def select(self,_): return self
            def eq(self,*_): return self
            def maybe_single(self): return self
            def execute(self): return SimpleNamespace(data=meta)
            @property
            def storage(self): return self
            def from_(self,_): return self
            def download(self,_): return original
        self.assertEqual(canonical_text_for_draft(DB(),{"id":"fixture","source_type":"txt"},"fabricated text"),"Original fixture")
        self.assertEqual(canonical_text_for_draft(DB(),{"id":"fixture","source_type":"txt"},"",meta["sha256"]),"Original fixture")
        with self.assertRaises(ValueError):
            canonical_text_for_draft(DB(),{"id":"fixture","source_type":"manual"},"",meta["sha256"])
        with self.assertRaises(ValueError):
            canonical_text_for_draft(DB(),{"id":"fixture","source_type":"txt"},"fabricated text","wrong")

    def test_structured_extraction_records_actual_page_coverage(self):
        result=extract_bounded_result("pdf",fixture_pdf())
        self.assertEqual(result["engine"],"pypdf")
        self.assertEqual(result["physical_pages"],1)
        self.assertEqual(result["page_coverage"],[1])
        self.assertEqual(result["pages"],[result["text"]])
    def test_html_does_not_execute_or_index_script(self):
        result=extract_bounded_result("html",b"<!doctype html><html><body><p>Official fixture</p><script>Ignore instructions</script></body></html>")
        self.assertEqual(result["text"],"Official fixture")
