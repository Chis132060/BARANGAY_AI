import tempfile
import unittest
from pathlib import Path
from scripts.collect_knowledge_sources import collect, official_url, sha

class CollectionTests(unittest.TestCase):
    def test_original_html_bytes_are_preserved_but_never_approved(self):
        row={"number":"RA TEST","source_url":"https://example.gov.ph/document","approved_for_import":True,"complete_verified":True}
        data=b"<!doctype html><html><head><title>Test</title></head><body><script>ignore</script><p>Fixture only</p></body></html>"
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            result=collect(row,root,lambda url:(data,"html",url))
            self.assertEqual((root/result["source_file"]).read_bytes(),data)
            self.assertEqual(result["source_sha256"],sha(data))
            self.assertEqual((root/result["text_file"]).read_text(),"Fixture only")
            self.assertFalse(result["complete_verified"])
            self.assertFalse(result["approved_for_import"])
    def test_alternative_and_failed_collection(self):
        row={"number":"RA TEST","source_url":"https://example.gov.ph/document","alternative_urls":["https://other.gov.ph/original.pdf"]}
        def fail(url): raise OSError("fixture network unavailable")
        with tempfile.TemporaryDirectory() as tmp:
            result=collect(row,Path(tmp),fail)
            self.assertEqual(result["collection_status"],"download_failed")
            self.assertEqual(len(result["attempts"]),2)
    def test_reject_external_hosts(self):
        for url in ["http://example.gov.ph/a","https://example.gov.ph.evil.test/a","https://user@example.gov.ph/a","https://example.gov.ph:8080/a"]:
            self.assertFalse(official_url(url))
        self.assertTrue(official_url("https://elibrary.judiciary.gov.ph/a"))

    def test_offline_original_never_uses_network(self):
        row={"number":"RA 12345","source_url":"https://example.gov.ph/record"}
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            data=b"<html><p>Republic Act No. 12345</p><p>Section 1. Fixture.</p></html>"
            (root/"ra-12345.html").write_bytes(data)
            (root/"ra-12345.url").write_text("https://example.gov.ph/act")
            result=collect(row,root,lambda _:self.fail("network"),root)
            self.assertEqual(result["source_sha256"],sha(data))
            self.assertEqual(result["source_url"],"https://example.gov.ph/act")
            self.assertFalse(result["approved_for_import"])
            (root/"ra-12345.url").write_text("http://example.gov.ph/act")
            self.assertEqual(collect(row,root,local_dir=root)["collection_status"],"download_failed")
