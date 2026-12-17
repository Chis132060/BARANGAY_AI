"""Zero-LLM conversational & strict domain-scope handler for Ate Sora.

Handles natural resident greetings, capability/help questions ("Unsay kaya nimo buhaton",
"anong makakaya mong gawin", "what can you do"), gratitude, and clearly out-of-field requests
(e.g. coding homework, recipes, lotto, gossip) strictly within Barangay Tandang Sora's civic
and government-service domain — with zero Gemini API quota consumed.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class ScopeMatch:
    kind: str  # CAPABILITIES | GREETING | GRATITUDE | OUT_OF_FIELD
    language: str  # tgl | ceb | en
    answer: str
    status: str  # PASS | OUT_OF_SCOPE


_CEBUANO_MARKERS = frozenset({
    "unsa", "unsay", "unsaon", "kinsa", "ngano", "nganong", "kanus-a",
    "buhaton", "mahimo", "nimo", "nako", "kanimo", "dinhi", "didto",
    "maayong", "daghang", "palihug", "palihog", "tabang", "gikulata",
    "gikawatan", "tambal", "lubong", "tigulang", "silingan", "tagpila",
    "kinahanglan", "ubos", "adunay", "naa", "wala", "dili", "karon",
    "og", "ug", "nga", "imong", "akong", "atong", "inyong", "kaayo",
})

_TAGALOG_MARKERS = frozenset({
    "ano", "anong", "sino", "sinong", "saan", "paano", "papaano", "bakit",
    "kailan", "magkano", "makakaya", "magagawa", "gawin", "mong", "mo",
    "po", "opo", "naman", "tungkol", "ilalim", "kumuha", "humingi",
    "tulong", "salamat", "maraming", "magandang", "kumusta", "kamusta",
    "barangay", "kapitbahay", "gamot", "libing", "pagkain", "basura",
    "ninakawan", "reklamo", "paalam", "sige",
})

_ENGLISH_MARKERS = frozenset({
    "what", "who", "how", "can", "you", "help", "services", "about",
    "hello", "hi", "hey", "good", "morning", "afternoon", "evening",
    "thank", "thanks", "bye", "goodbye", "please", "write", "solve",
    "recipe", "code", "python", "weather", "movie", "song",
})

# Queries that clearly ask an actual in-field barangay/law/welfare question —
# NEVER intercept these as a pure greeting or out-of-field refusal.
_IN_FIELD_TOPIC_RE = re.compile(
    r"\b(?:"
    r"r\.?\s*a\.?\s*\d{3,5}|republic\s+act|act\s+no\.?\s*\d+|ordinance|ordinansa|"
    r"clearance|indigency|residency|business\s+permit|cedula|blotter|lupon|katarungang|"
    r"dswd|aics|cswdd|4ps|pantawid|ayuda|malasakit|philhealth|osca|pwd|senior\s+citizen|"
    r"solo\s+parent|vawc|bpo|protection\s+order|safe\s+spaces|harassment|voyeurism|"
    r"child\s+(?:protection|abuse|labor)|juvenile|theft|robbery|nakaw|ninakawan|holdap|kawat|gikawatan|"
    r"solid\s+waste|illegal\s+dumping|basura|sanitation|clean\s+air|clean\s+water|"
    r"drrm|disaster|bagyo|baha|lindol|linog|sunog|fire\s+code|evacuation|"
    r"dangerous\s+drugs|droga|rabies|kagat\s+ng\s+aso|animal\s+welfare|"
    r"first\s+time\s+jobseeker|consumer\s+act|data\s+privacy|cybercrime|"
    r"barangay\s+(?:health|captain|hall|council|official|tanod|duties|services)|"
    r"medical\s+assistance|burial\s+assistance|food\s+assistance|crisis\s+assistance|"
    r"tulong\s+(?:medikal|sa\s+ospital|sa\s+libing|sa\s+pagkain)|tabang\s+(?:medikal|sa\s+ospital|sa\s+lubong)|"
    r"gamot|tambal|ospital|libing|lubong|namatayan|kapitbahay|silingan|reklamo|away\s+sa|"
    r"butuan|tandang\s+sora|caraga|citizen'?s?\s+charter"
    r")\b",
    re.IGNORECASE,
)

# 1. Capabilities / Identity / Help ("Unsay kaya nimo buhaton", "anong makakaya mong gawin", etc.)
_CAPABILITIES_RE = re.compile(
    r"(?:"
    r"\b(?:unsa(?:y)?|ano(?:ng)?|what)\s+(?:ang\s+)?(?:kaya|makakaya|mahimo|magagawa|maitutulong|ikatabang|puwede(?:ng)?|pwede(?:ng)?|mga\s+kaya)\b[\s\S]{0,40}\b(?:buhaton|gawin|itabang|maitulong|matulong|ikatabang|do|help|serbisyo|sabihin|sagutin|tubagon|mo|nimo)?|"
    r"\b(?:what\s+can\s+you\s+do|how\s+can\s+you\s+help|what\s+do\s+you\s+do|who\s+are\s+you|what\s+are\s+you)\b|"
    r"\b(?:sino\s+(?:ka|si\s+ate\s+sora)|kinsa\s+(?:ka|si\s+ate\s+sora)|ano\s+ka|unsa\s+ka)\b|"
    r"\b(?:paano\s+ka\s+makakatulong|unsaon\s+nimo\s+pagtabang|paano\s+gamitin\s+(?:si\s+)?ate\s+sora)\b|"
    r"\b(?:ano(?:ng)?\s+(?:ang\s+)?(?:mga\s+)?(?:tanong|topics?|paksa|serbisyo)\s+(?:ang\s+)?(?:puwede|pwede|kaya|dito|sa\s+barangay|ng\s+barangay))\b|"
    r"\b(?:unsa(?:y)?\s+(?:ang\s+)?(?:mga\s+)?(?:pangutana|serbisyo)\s+(?:nga\s+)?(?:pwede|mahimo|sa\s+barangay))\b|"
    r"\b(?:pwede|puwede)\s+(?:ba\s+)?(?:ako\s+)?(?:magtanong|mangutana)\b|"
    r"\b(?:may\s+tanong\s+ako|naa\s+koy\s+pangutana|i\s+have\s+a\s+question)\b|"
    r"^\s*(?:help|tulong|tabang|menu|info|about|ate\s+sora\s*\??)\s*[?!.]*\s*$"
    r")",
    re.IGNORECASE,
)

# 2. Pure Greetings (short, no actual question)
_GREETING_RE = re.compile(
    r"^\s*(?:"
    r"hi|hello|hey|yo|helo|kumusta|kamusta|musta|uy|hoy|"
    r"good\s+(?:morning|afternoon|evening|day)|"
    r"magandang\s+(?:umaga|hapon|gabi|araw)|"
    r"maayong\s+(?:buntag|udto|hapon|gabii|adlaw)"
    r")(?:\s+(?:po|ate\s+sora|sora|po\s+ate\s+sora|din|rin|sa\s+inyo|ninyo|kaninyo|ka))*\s*[?!.,]*\s*$",
    re.IGNORECASE,
)

# 3. Pure Gratitude / Closing
_GRATITUDE_RE = re.compile(
    r"^\s*(?:(?:ok|okay|sige|cge|ge|noted|ahh?)\s+)?(?:"
    r"salamat|maraming\s+salamat|daghang\s+salamat|thank\s+you|thanks|ty|tysm|thx|"
    r"bye|goodbye|paalam|babye|hanggang\s+sa\s+muli|ampay|amping"
    r")(?:\s+(?:po|kaayo|ate\s+sora|sora|po\s+ate\s+sora|ha|na\s+lang))*\s*[?!.,]*\s*$",
    re.IGNORECASE,
)

# 4. Clearly Out-of-Field Requests (strictly keep Ate Sora inside Barangay / Government / Legal scope)
_OUT_OF_FIELD_RE = re.compile(
    r"\b(?:"
    r"python|javascript|typescript|java\s+code|c\+\+|html\s+code|css\s+code|react\s+code|sql\s+query|"
    r"debug\s+my\s+code|write\s+(?:a\s+)?(?:code|script|program|essay|poem|story|song|love\s+letter)|"
    r"gumawa\s+ng\s+(?:tula|kwento|essay|kanta|code)|"
    r"recipe|how\s+to\s+cook|paano\s+magluto|unsaon\s+pagluto|"
    r"bitcoin|crypto|ethereum|stock\s+market|forex|trading\s+tips|"
    r"lotto\s+number|swertres|jueteng|betting\s+tips|pusta|"
    r"horoscope|zodiac|tarot|love\s+life|crush\s+ko|jowa|bf\s+ko|gf\s+ko|"
    r"nba\s+score|pba\s+score|mobile\s+legends|mlbb|valorant|dota|genshin|"
    r"movie\s+recommendation|anime\s+recommendation|k-?drama|"
    r"solve\s+for\s+x|quadratic\s+equation|integral\s+of|derivative\s+of|math\s+homework"
    r")\b",
    re.IGNORECASE,
)


def _pick_conversational_language(query: str, selected_language: str) -> str:
    tokens = set(re.findall(r"[a-zA-Z0-9-]+", query.lower()))
    ceb_hits = len(tokens & _CEBUANO_MARKERS)
    tgl_hits = len(tokens & _TAGALOG_MARKERS)
    en_hits = len(tokens & _ENGLISH_MARKERS)

    if ceb_hits >= 1 and ceb_hits >= tgl_hits:
        return "ceb"
    if tgl_hits >= 1 and tgl_hits > ceb_hits:
        return "tgl"
    if en_hits >= 2 and ceb_hits == 0 and tgl_hits == 0:
        return "en"
    return selected_language if selected_language in {"tgl", "ceb", "en"} else "tgl"


_CAPABILITIES_ANSWERS = {
    "ceb": (
        "Kumusta! Ako si **Ate Sora**, ang opisyal nga Barangay AI assistant sa **Barangay Tandang Sora, Butuan City**. "
        "Matabangan tika sulod sa opisyal nga serbisyo ug verified nga dokumento sa barangay ug gobyerno:\n\n"
        "1. **Mga Serbisyo ug Dokumento sa Barangay** — giya alang sa Barangay Clearance, Certificate of Indigency, Certificate of Residency, Business Permit, ug Katarungang Pambarangay / Lupon.\n"
        "2. **Social Welfare ug Tabang sa Gobyerno** — DSWD AICS (medical, food, burial, crisis assistance), Butuan CSWDD referrals, 4Ps, Senior Citizens (RA 9994), PWD (RA 7277), ug Solo Parents (RA 11861).\n"
        "3. **Opisyal nga Balaod ug Ordinansa sa Butuan City** — VAWC (RA 9262), Child Protection (RA 7610), Safe Spaces (RA 11313), Solid Waste ug Anti-Illegal Dumping (RA 9003 / Ord. 5445-2017), Sanitation, Disaster Preparedness (RA 10121), PhilHealth/UHC, Revised Penal Code (Theft/Robbery), First Time Jobseekers (RA 11261), Data Privacy, ug uban pa.\n\n"
        "*Limitasyon:* Nagabase lang ko sa verified nga opisyal nga rekord ug dili ko makahimo og dili kumpirmadong bayranan/schedule o maka-file og aplikasyon para kanimo. Alang sa personal nga rekord o eksaktong bayad, palihug moduol sa Barangay Hall.\n\n"
        "**Pwede nimong ipangutana karon:**\n"
        "- *\"Asa ko makapangayo og medical o food assistance sa DSWD AICS sa Butuan?\"*\n"
        "- *\"Unsa ang mga benepisyo sa senior citizen ubos sa RA 9994?\"*\n"
        "- *\"Unsay buhaton kung adunay kaso sa VAWC o pagpangulata?\"*\n"
        "- *\"Unsa ang balaod mahitungod sa solid waste ug bawal nga paglabay og basura?\"*"
    ),
    "tgl": (
        "Kumusta! Ako si **Ate Sora**, ang opisyal na Barangay AI assistant ng **Barangay Tandang Sora, Butuan City**. "
        "Matutulungan kita sa mga paksang sakop ng barangay, lokal na ordinansa, at serbisyo ng gobyerno batay sa mga verified na dokumento:\n\n"
        "1. **Mga Serbisyo at Dokumento ng Barangay** — gabay para sa Barangay Clearance, Certificate of Indigency, Certificate of Residency, Business Permit, at Katarungang Pambarangay / Lupon.\n"
        "2. **Social Welfare at Tulong ng Gobyerno** — DSWD AICS (medical, food, burial, crisis assistance), Butuan CSWDD referrals, 4Ps, Senior Citizens (RA 9994), PWD (RA 7277), at Solo Parents (RA 11861).\n"
        "3. **Mga Opisyal na Batas at Ordinansa ng Butuan City** — VAWC (RA 9262), Child Protection (RA 7610), Safe Spaces (RA 11313), Solid Waste at Anti-Illegal Dumping (RA 9003 / Ord. 5445-2017), Sanitation, Disaster Preparedness (RA 10121), PhilHealth/UHC, Revised Penal Code (Theft/Robbery), First Time Jobseekers (RA 11261), Data Privacy, at iba pa.\n\n"
        "*Paalala:* Sumasagot lang ako batay sa mga verified na opisyal na dokumento. Hindi ako nag-iimbento ng lokal na bayarin o schedule, hindi makakapag-file o makakapag-approve ng request para sa iyo, at hindi sumasagot sa mga paksang labas sa serbisyong pambarangay at panggobyerno.\n\n"
        "**Mga halimbawa ng puwede mong itanong:**\n"
        "- *\"Saan ako puwedeng humingi ng medical o food assistance sa DSWD AICS?\"*\n"
        "- *\"Ano ang mga benepisyo ng senior citizen o PWD?\"*\n"
        "- *\"Ano ang gagawin kapag may kaso ng VAWC o pang-aabuso?\"*\n"
        "- *\"Ano ang patakaran sa solid waste at illegal dumping?\"*"
    ),
    "en": (
        "Hello! I am **Ate Sora**, the official Barangay AI assistant for **Barangay Tandang Sora, Butuan City**. "
        "I can help you strictly within verified barangay, civic, and government-service topics:\n\n"
        "1. **Barangay Services & Certificates** — guidance on Barangay Clearance, Certificate of Indigency, Certificate of Residency, Business Permits, and Katarungang Pambarangay / Lupon disputes.\n"
        "2. **Social Welfare & Assistance** — DSWD AICS (medical, food, burial, and crisis assistance), Butuan CSWDD referrals, 4Ps, Senior Citizens (RA 9994), PWDs (RA 7277), and Solo Parents (RA 11861).\n"
        "3. **Philippine Laws & Butuan City Ordinances** — VAWC (RA 9262), Child Protection (RA 7610), Safe Spaces (RA 11313), Solid Waste & Anti-Illegal Dumping (RA 9003 / Ord. 5445-2017), Sanitation, DRRM & Fire Safety, PhilHealth/UHC, Revised Penal Code (Theft/Robbery), First Time Jobseekers (RA 11261), Data Privacy, and more.\n\n"
        "*Scope note:* I answer strictly from verified official records. I cannot invent unconfirmed local fees or office hours, submit or approve requests on your behalf, or assist with unrelated non-government topics.\n\n"
        "**Try asking me:**\n"
        "- *\"Where can I request DSWD AICS medical or food assistance in Butuan?\"*\n"
        "- *\"What are the benefits of senior citizens under RA 9994?\"*\n"
        "- *\"What is the difference between theft and robbery under the Revised Penal Code?\"*"
    ),
}

_GREETING_ANSWERS = {
    "ceb": (
        "Maayong adlaw! Ako si **Ate Sora**, ang imong Barangay AI assistant sa Barangay Tandang Sora, Butuan City. "
        "Unsa ang akong ikatabang kanimo karon mahitungod sa mga serbisyo sa barangay, tabang sa DSWD/CSWDD, o mga opisyal nga balaod ug ordinansa?"
    ),
    "tgl": (
        "Magandang araw! Ako si **Ate Sora**, ang iyong Barangay AI assistant ng Barangay Tandang Sora, Butuan City. "
        "Paano kita matutulungan ngayon tungkol sa mga serbisyo ng barangay, tulong mula sa DSWD/CSWDD, o mga opisyal na batas at ordinansa?"
    ),
    "en": (
        "Hello! I'm **Ate Sora**, your Barangay AI assistant for Barangay Tandang Sora, Butuan City. "
        "How can I help you today with barangay services, DSWD/CSWDD assistance, or verified Philippine laws and Butuan City ordinances?"
    ),
}

_GRATITUDE_ANSWERS = {
    "ceb": (
        "Walay sapayan! Kung naa pa kay pangutana mahitungod sa serbisyo sa Barangay Tandang Sora, tabang sa gobyerno, o opisyal nga balaod, pangutana lang dinhi bisan kanus-a. Amping!"
    ),
    "tgl": (
        "Walang anuman! Kung may iba ka pang tanong tungkol sa mga serbisyo ng Barangay Tandang Sora, tulong ng gobyerno, o opisyal na batas, magtanong ka lang anumang oras. Mag-ingat po!"
    ),
    "en": (
        "You're welcome! Whenever you have questions about Barangay Tandang Sora services, government assistance, or official laws and ordinances, feel free to ask anytime. Take care!"
    ),
}

_OUT_OF_FIELD_ANSWERS = {
    "ceb": (
        "Pasayloa ko, apan gawas kana sa akong sakop isip **Ate Sora** sa Barangay Tandang Sora. "
        "Makatabang lang ko sa mga pangutana mahitungod sa **serbisyo ug dokumento sa barangay**, **DSWD/CSWDD ug social welfare assistance** (senior citizen, PWD, 4Ps, solo parent), ug **opisyal nga balaod sa Pilipinas ug ordinansa sa Butuan City**.\n\n"
        "Kung naa kay pangutana sulod niini nga mga paksa, malipay ko nga motabang!"
    ),
    "tgl": (
        "Paumanhin, pero labas iyan sa sakop ko bilang **Ate Sora** ng Barangay Tandang Sora. "
        "Naka-focus lang ako sa mga tanong tungkol sa **serbisyo at dokumento ng barangay**, **tulong ng DSWD/CSWDD at social welfare** (senior citizen, PWD, 4Ps, solo parent), at **mga opisyal na batas ng Pilipinas at ordinansa ng Butuan City**.\n\n"
        "Kung may tanong ka sa mga paksang ito, handa akong tumulong!"
    ),
    "en": (
        "I'm sorry, that topic is outside my scope as **Ate Sora**, the Barangay Tandang Sora assistant. "
        "I only handle questions about **barangay services and certificates**, **DSWD/CSWDD and social welfare assistance** (senior citizens, PWDs, 4Ps, solo parents), and **verified Philippine laws and Butuan City ordinances**.\n\n"
        "Feel free to ask me anything within those civic and barangay topics!"
    ),
}


def match_conversational_scope(query: str, selected_language: str = "tgl") -> Optional[ScopeMatch]:
    """Return an immediate, strictly in-field reply for conversational or out-of-field messages.

    Returns None for substantive in-field questions so they proceed through verified RAG retrieval.
    """
    cleaned = unicodedata.normalize("NFKC", (query or "").strip())
    if not cleaned:
        return None

    lang = _pick_conversational_language(cleaned, selected_language)

    # 1. Pure greeting (never intercepts "Hi Ate Sora, ano ang RA 9994?")
    if _GREETING_RE.match(cleaned):
        return ScopeMatch(kind="GREETING", language=lang, answer=_GREETING_ANSWERS[lang], status="PASS")

    # 2. Pure gratitude / farewell
    if _GRATITUDE_RE.match(cleaned):
        return ScopeMatch(kind="GRATITUDE", language=lang, answer=_GRATITUDE_ANSWERS[lang], status="PASS")

    # If the user asks about an actual barangay/law/welfare topic, ALWAYS route to verified RAG.
    if _IN_FIELD_TOPIC_RE.search(cleaned):
        return None

    # 3. Capabilities / Identity / Help ("Unsay kaya nimo buhaton", "anong makakaya mong gawin", etc.)
    if _CAPABILITIES_RE.search(cleaned) and len(cleaned.split()) <= 16:
        return ScopeMatch(kind="CAPABILITIES", language=lang, answer=_CAPABILITIES_ANSWERS[lang], status="PASS")

    # 4. Clearly out-of-field request (strictly enforce barangay/civic domain boundary)
    if _OUT_OF_FIELD_RE.search(cleaned):
        return ScopeMatch(kind="OUT_OF_FIELD", language=lang, answer=_OUT_OF_FIELD_ANSWERS[lang], status="OUT_OF_SCOPE")

    return None
