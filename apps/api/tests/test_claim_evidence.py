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

    def test_numbers_stay_bound_to_the_correct_reference(self):
        quote="Section 7. Eligible residents receive 1,500 pesos on 2025-06-15."
        for answer,expected in (
            ("Section 7 provides PHP1500.",True),
            ("Sa Seksyon 7, 1500 piso ang ayuda.",True),
            ("Sa Section 7, PHP1500 ang benefit.",True),
            ("Ang ayuda kay 1500 pesos.",True),
            ("Section 1500 provides PHP7.",False),
            ("The benefit is PHP9000.",False),
            ("Available 2025-15-06.",False),
            ("RA 1500 sets the benefit.",False),
        ):
            claim={"statement":answer,"quote":quote,"source":"c"}
            with self.subTest(answer=answer):
                self.assertEqual(check_document_claims({"answer":answer,"claims":[claim],"sources":["c"]},{"c":quote}),expected)

    def test_collection_day_must_match_across_languages(self):
        quote = "Recycling collection is on Monday."
        for day, expected in (("Friday", False), ("Biyernes", False), ("Lunes", True)):
            answer = f"Tuwing {day} ang koleksyon."
            claim = dict(statement=answer, quote=quote, source="c")
            data = dict(answer=answer, claims=[claim], sources=["c"])
            with self.subTest(day=day):
                self.assertEqual(check_document_claims(data, {"c":quote}), expected)
