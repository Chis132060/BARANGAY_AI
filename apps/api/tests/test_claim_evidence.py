import unittest
from services.ingestion.claim_evidence import check_document_claims,citation_label

class ClaimEvidenceTests(unittest.TestCase):
    def test_supported_quote_and_amount(self):
        evidence={"c":"Section 7. Eligible residents receive 1,500 pesos."}
        claim={"statement":"Makakatanggap ng 1500 pesos.","quote":"Eligible residents receive 1,500 pesos.","source":"c"}
        data={"answer":claim["statement"],"claims":[claim],"sources":["c"]}
        self.assertTrue(check_document_claims(data,evidence))
        self.assertFalse(check_document_claims({**data,"answer":"Makakatanggap ng 9000 pesos.","claims":[{**claim,"statement":"Makakatanggap ng 9000 pesos."}]},evidence))
        self.assertFalse(check_document_claims({**data,"answer":data["answer"]+" No application needed."},evidence))
        self.assertFalse(check_document_claims({**data,"claims":[{**claim,"quote":"Fabricated supporting text."}]},evidence))
        self.assertFalse(check_document_claims({**data,"sources":["unknown"]},evidence))
    def test_citations_from_metadata_only(self):
        chunk={"document_title":"RA fixture","document_source":"https://example.gov.ph/law.pdf","metadata":{"page_number":7,"section":"Section 2"}}
        self.assertEqual(citation_label(chunk),"RA fixture · p. 7 · Section 2; Official source: https://example.gov.ph/law.pdf")
        self.assertNotIn("Official source",citation_label({**chunk,"document_source":"https://example.gov.ph.evil/law.pdf"}))
        self.assertNotIn("p.",citation_label({**chunk,"metadata":{"page_number":"7"}}))
