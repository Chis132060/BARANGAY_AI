#!/usr/bin/env python3
"""Verify RA 6713 9-page OCR text against authoritative statutory text (Lawphil) and inspect every section/page."""
import difflib
import json
import re
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen

import truststore
truststore.inject_into_ssl()

ZIP_PATH = Path(r"C:\Users\donne\Downloads\Sora-source-review.zip")
OUT_DIR = Path(r"c:\Users\donne\Downloads\BARANGAY_AI\scratch\local-knowledge-corpus\reports")
OUT_DIR.mkdir(parents=True, exist_ok=True)


class StripHTML(HTMLParser):
    ignored = {"script", "style", "head"}
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = []
        self.parts = []
    def handle_starttag(self, tag, attrs):
        if tag in self.ignored: self.hidden.append(tag)
        elif not self.hidden and tag in {"p", "br", "li", "div", "tr", "h1", "h2", "h3"}: self.parts.append("\n")
    def handle_endtag(self, tag):
        if self.hidden and tag == self.hidden[-1]: self.hidden.pop()
    def handle_data(self, data):
        if not self.hidden: self.parts.append(data)
    def text(self):
        return "\n".join(ln.strip() for ln in "".join(self.parts).splitlines() if ln.strip())


def norm_words(s: str):
    return re.findall(r"[a-z0-9]+", s.lower())


def main():
    with zipfile.ZipFile(ZIP_PATH) as z:
        ocr_raw = z.read("RA-6713-OCR.txt").decode("utf-8", errors="replace")

    req = Request("https://lawphil.net/statutes/repacts/ra1989/ra_6713_1989.html", headers={"User-Agent": "BarangayAI-OCRVerify/1.0"})
    html = urlopen(req, timeout=20).read().decode("utf-8", errors="replace")
    p = StripHTML(); p.feed(html)
    ref_text = p.text()
    # Slice ref_text from Section 1 through Approved, February 20, 1989
    m_start = re.search(r"Section\s+1\.\s+Title", ref_text, re.I)
    m_end = re.search(r"Approved[,:]?\s*February\s+20,\s*1989", ref_text, re.I)
    ref_body = ref_text[m_start.start(): m_end.end()] if (m_start and m_end) else ref_text

    o_start = re.search(r"Section\s+1\.\s+Title", ocr_raw, re.I)
    o_end = re.search(r"Approved[,:]?\s*February\s+20,\s*1989", ocr_raw, re.I)
    ocr_body = ocr_raw[o_start.start(): o_end.end()] if (o_start and o_end) else ocr_raw
    # Remove page markers and standalone compendium page numbers (21..29) before word comparison
    ocr_clean = re.sub(r"---\s*Page\s+\d+\s*---", " ", ocr_body)
    ocr_clean = re.sub(r"(?m)^\s*2[1-9]\s*$", "", ocr_clean)

    ref_words = norm_words(ref_body)
    ocr_words = norm_words(ocr_clean)
    sm = difflib.SequenceMatcher(None, ref_words, ocr_words)
    ratio = round(sm.ratio() * 100, 2)

    diffs = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag != "equal":
            diffs.append({
                "op": tag,
                "reference": " ".join(ref_words[i1:i2]),
                "ocr": " ".join(ocr_words[j1:j2]),
            })

    pages = ocr_raw.split("--- Page ")[1:]
    sections = re.findall(r"(?m)^Section\s+(\d+)\.", ocr_raw)
    report = {
        "document": "RA 6713 — Code of Conduct and Ethical Standards for Public Officials and Employees",
        "original_pdf": "originals/ra-6713-36380d04a643.pdf",
        "reference_corroboration_url": "https://lawphil.net/statutes/repacts/ra1989/ra_6713_1989.html",
        "page_count": len(pages),
        "sections_detected": [int(s) for s in sections],
        "all_17_sections_present_in_order": [int(s) for s in sections] == list(range(1, 18)),
        "approval_date_verified": bool(re.search(r"Approved,\s*February\s+20,\s*1989", ocr_raw)),
        "word_similarity_pct": ratio,
        "reference_word_count": len(ref_words),
        "ocr_word_count": len(ocr_words),
        "discrepancy_count": len(diffs),
        "discrepancies": diffs[:40],
        "human_visual_review_completed": False,
        "note": "Automated cross-check against authoritative statutory text completed. Human visual sign-off against the 9 scanned PDF pages is still required before setting complete_verified=true for production publication.",
    }
    (OUT_DIR / "ra-6713-ocr-verification.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "discrepancies"}, indent=2))
    print(f"Sample discrepancies ({len(diffs)} total):")
    for d in diffs[:15]:
        print(" ", d)


if __name__ == "__main__":
    main()
