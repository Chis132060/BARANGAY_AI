"""Deterministic evidence checks and resident-safe citation labels."""
import re
from urllib.parse import urlsplit

def norm(value):
    return " ".join(str(value).casefold().split())

def numbers(value):
    # Normalize digit grouping, but preserve decimals and date punctuation.
    return {m.replace(",","") for m in re.findall(r"\d+(?:,\d{3})*(?:\.\d+)?(?:[/-]\d+)*%?",str(value))}

_WEEKDAYS = {
    alias: day
    for day, aliases in enumerate((
        "monday mondays lunes", "tuesday tuesdays martes",
        "wednesday wednesdays miyerkules mierkules",
        "thursday thursdays huwebes hwebes", "friday fridays biyernes biernes",
        "saturday saturdays sabado", "sunday sundays linggo domingo",
    ))
    for alias in aliases.split()
}


def weekdays(value):
    # Bare "linggo" can also mean week. Only treat it as Sunday in day phrases.
    text = norm(value)
    days = {_WEEKDAYS[w] for w in re.findall(r"\w+", text) if w in _WEEKDAYS and w != "linggo"}
    if re.search(r"\b(?:tuwing|araw ng|sa) linggo\b", text):
        days.add(_WEEKDAYS["linggo"])
    return days


def references(value):
    # Bind amounts, section numbers and statutory identifiers to their units.
    result=set()
    for kind,pattern in (
        ("peso",r"(?:php|₱|\bp)\s*(\d+(?:,\d{3})*(?:\.\d+)?)"),
        ("peso",r"(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:pesos?|piso)\b"),
        ("section",r"\b(?:sec(?:tion)?\.?|seksyon|seksiyon)\s*(\d+(?:\.\d+)*)"),
        ("act",r"\b(?:republic act|r\.?\s*a\.?)\s*(?:no\.?\s*)?(\d+)"),
    ):
        result.update((kind,x.replace(",","")) for x in re.findall(pattern,norm(value)))
    return result

def check_document_claims(data,evidence):
    if not isinstance(data,dict) or not isinstance(data.get("answer"),str):
        return False
    claims=data.get("claims")
    sources=data.get("sources")
    if not isinstance(claims,list) or not claims or not isinstance(sources,list):
        return False
    if not all(isinstance(s,str) for s in sources):
        return False
    used=set()
    statements=[]
    for claim in claims:
        if not isinstance(claim,dict): return False
        statement=claim.get("statement")
        quote=claim.get("quote")
        source=claim.get("source")
        if not all(isinstance(v,str) and v.strip() for v in (statement,quote,source)):
            return False
        if source not in sources or source not in evidence:
            return False
        if len(norm(quote))<12 or norm(quote) not in norm(evidence[source]):
            return False
        if not numbers(statement)<=numbers(quote) or not references(statement)<=references(quote):
            return False
        if not weekdays(statement) <= weekdays(quote): return False
        used.add(source)
        statements.append(statement)
    # Prevent uncited extra claims elsewhere in the answer. This is not
    # a semantic entailment proof; negation and paraphrase still need review.
    return norm(data["answer"])==norm("\n".join(statements)) and used==set(sources)

def citation_label(chunk):
    meta=chunk.get("metadata")
    meta=meta if isinstance(meta,dict) else {}
    title=str(chunk.get("document_title") or meta.get("title") or "Official knowledge document").replace(";"," ").strip()[:180]
    page=meta.get("page_number")
    section=meta.get("section")
    if not section:
        headings=set(re.findall(r"(?im)^\s*#*\s*(?:section|sec\.)\s+(\d+(?:\.\d+)*[a-z]?)\b",str(chunk.get("content") or "")))
        if len(headings)==1:
            section="Section "+headings.pop()
    parts=[title]
    if isinstance(page,int) and not isinstance(page,bool) and 1<=page<=200:
        parts.append("p. "+str(page))
    if isinstance(section,str) and section.strip() and len(section)<=100:
        parts.append(section.strip().replace(";"," "))
    source=chunk.get("document_source") or meta.get("source_url")
    if isinstance(source,str):
        try:
            url=urlsplit(source)
            if url.scheme=="https" and url.hostname and url.hostname.endswith(".gov.ph") and not url.username and not url.password and url.port in (None,443) and not re.search(r"[\s;]",source):
                return " · ".join(parts)+"; Official source: "+source
        except ValueError:
            pass
    return " · ".join(parts)
