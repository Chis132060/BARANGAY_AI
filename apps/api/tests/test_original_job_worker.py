import unittest
from services.ingestion.original_job_worker import official_url,ready,can_auto_publish

class OriginalJobTests(unittest.TestCase):
    def setUp(self):
        self.job={"reviewed_by":"fixture","reviewed_source":"https://example.gov.ph/doc","original_sha256":"a"*64}
        self.doc={"source_reference":self.job["reviewed_source"],"audience":"public","status":"draft"}
        self.evidence={"original_sha256":"a"*64,"text_sha256":"b"*64,"warnings":[]}
    def test_review_permission_and_audience(self):
        self.assertTrue(can_auto_publish(self.job,self.doc,self.evidence,None,lambda _:True))
        self.assertFalse(can_auto_publish(self.job,self.doc,self.evidence,None,lambda _:False))
        self.assertFalse(can_auto_publish(self.job,{**self.doc,"audience":"staff"},self.evidence,None,lambda _:True))
        self.assertFalse(can_auto_publish(self.job,{**self.doc,"revision_of":"prior"},self.evidence,None,lambda _:True))
    def test_ocr_warning_requires_reviewed_exact_hash(self):
        evidence={**self.evidence,"warnings":["OCR review required"]}
        self.assertFalse(can_auto_publish(self.job,self.doc,evidence,None,lambda _:True))
        provenance={"reviewed_text_sha256":"b"*64,"original_sha256":"a"*64,"source_url":self.doc["source_reference"]}
        self.assertTrue(can_auto_publish(self.job,self.doc,evidence,provenance,lambda _:True))
        self.assertFalse(can_auto_publish(self.job,self.doc,evidence,{**provenance,"reviewed_text_sha256":"x"},lambda _:True))
    def test_no_fake_index_readiness(self):
        self.assertFalse(ready({"total_chunks":0,"indexed_chunks":0}))
        self.assertFalse(ready({"total_chunks":2,"indexed_chunks":1}))
        self.assertFalse(ready({"total_chunks":2,"indexed_chunks":2,"failed_jobs":1}))
        self.assertTrue(ready({"total_chunks":2,"indexed_chunks":2}))
    def test_only_official_urls(self):
        for url in ("http://example.gov.ph/","https://example.gov.ph.evil/","https://user@example.gov.ph/","https://example.gov.ph:8000/"):
            self.assertFalse(official_url(url))
    def test_local_source_reference_and_http_rejection(self):
        local_job={**self.job,"reviewed_source":"Barangay Tandang Sora Ordinance No. 2026-01"}
        local_doc={**self.doc,"source_reference":local_job["reviewed_source"]}
        self.assertTrue(can_auto_publish(local_job,local_doc,self.evidence,None,lambda _:True))
        self.assertFalse(can_auto_publish(local_job,local_doc,self.evidence,None,lambda _:False))
        http_job={**self.job,"reviewed_source":"http://example.gov.ph/doc"}
        http_doc={**self.doc,"source_reference":http_job["reviewed_source"]}
        self.assertFalse(can_auto_publish(http_job,http_doc,self.evidence,None,lambda _:True))
