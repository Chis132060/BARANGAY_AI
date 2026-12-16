import unittest
import tempfile
from pathlib import Path
from scripts.knowledge_import import prepare, sha, existing_duplicate, official_url

class ImportValidationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
        original=b"%PDF-1.7\nsynthetic unit-test fixture\n%%EOF\n"
        text=b"Test fixture only. Not an official law."
        (self.root/"source.pdf").write_bytes(original)
        (self.root/"source.txt").write_bytes(text)
        self.row={"number":"RA 12345","official_version":"as enacted","jurisdiction":"Philippines","title":"Synthetic QA fixture","category":"legal","source_url":"https://example.gov.ph/test.pdf","publication_date":"2026-01-01","legal_status_review":"Synthetic test metadata","reviewed_by":"fixture","reviewed_at":"2026-01-02","source_file":"source.pdf","source_sha256":sha(original),"text_file":"source.txt","text_sha256":sha(text),"format":"pdf","complete_verified":True,"approved_for_import":True}
    def tearDown(self): self.tmp.cleanup()
    def test_prepare_and_deterministic_id(self):
        first=prepare([self.row],self.root)
        self.assertEqual(first[0]["id"],prepare([self.row],self.root)[0]["id"])
    def test_reject_duplicate_and_unreviewed(self):
        for rows in ([self.row,self.row],[{**self.row,"complete_verified":False}],[{**self.row,"source_sha256":"wrong"}]):
            with self.assertRaises(ValueError): prepare(rows,self.root)
    def test_official_url_and_dedupe(self):
        self.assertFalse(official_url("https://example.gov.ph.evil.example/test"))
        self.assertFalse(official_url("http://example.gov.ph/test"))
        self.assertTrue(existing_duplicate(prepare([self.row],self.root)[0],[{"id":"other","title":"Republic Act No. 12345"}]))
        self.assertTrue(existing_duplicate(prepare([self.row],self.root)[0],[{"id":"other","title":"Different title","file_url":self.row["source_url"]}]))
    def test_path_escape(self):
        with self.assertRaises(ValueError): prepare([{**self.row,"source_file":"../outside.pdf"}],self.root)
