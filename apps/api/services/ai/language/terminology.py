from typing import Dict, List, Set

# Official Barangay, Social Welfare, and Philippine Legal terminology mapping
# to everyday Tagalog, Cebuano/Bisaya, and Taglish resident phrasing.
# Assists Hybrid Search so residents don't need to memorize Republic Act numbers.
BARANGAY_TERMINOLOGY: Dict[str, List[str]] = {
    "barangay clearance": [
        "clearance", "barangay clearance", "clearance sa barangay", "clrance", "clrnc",
    ],
    "certificate of indigency": [
        "indigency", "certificate of indigency", "walang pambayad", "mahirap", "kabus", "pobre",
    ],
    "certificate of residency": [
        "residency", "certificate of residency", "residency cert", "paninirahan", "lumulupyo", "nagpuyo",
    ],
    "business permit": [
        "permit", "business permit", "business clearance", "permit sa negosyo", "negosyo", "tindahan",
    ],
    "fee": [
        "bayad", "pabayad", "bayranan", "gasto", "payment", "pila", "tagpila", "how much", "magkano",
    ],
    "requirements": [
        "requirements", "kinahanglan", "dad on", "dad-on", "reqs", "kailangan", "dokumento",
    ],
    "location": [
        "asa", "asa dapit", "asa makuha", "where", "location", "kuhanan", "saan",
    ],
    "barangay captain": [
        "captain", "kapitan", "kap", "punong barangay",
    ],
    "kagawad": [
        "kagawad", "konsehal", "councilor",
    ],
    "katarungang pambarangay lupon amicable settlement": [
        "katarungang pambarangay", "lupon", "blotter", "reklamo", "magreklamo",
        "kapitbahay", "silingan", "away", "utang", "husay", "kasabutan", "barangay justice",
        "dispute", "mediation", "conciliation",
    ],
    "DSWD AICS medical burial food crisis assistance": [
        "aics", "dswd", "cswdd", "ayuda", "medical assistance", "burial assistance", "food assistance",
        "crisis assistance", "tulong sa ospital", "tulong medikal", "tabang medikal", "pambili ng gamot",
        "gamot", "tambal", "ospital", "hospital bill", "namatayan", "libing", "lubong", "pagkain", "krisis",
    ],
    "Malasakit Centers RA 11463": [
        "malasakit", "malasakit center", "bayarin sa ospital",
    ],
    "Pantawid Pamilyang Pilipino Program 4Ps RA 11310": [
        "4ps", "pantawid", "conditional cash",
    ],
    "senior citizen RA 9994 OSCA PhilHealth RA 10645": [
        "senior", "senior citizen", "matanda", "lolo", "lola", "tigulang", "osca", "pension", "pensyon",
    ],
    "persons with disability PWD RA 7277 RA 10754": [
        "pwd", "kapansanan", "baldado", "disability", "disabled", "person with disability",
    ],
    "solo parent RA 11861 RA 8972": [
        "solo parent", "single mom", "single dad", "single parent", "nag-iisang magulang", "nag-inusarang ginikanan",
    ],
    "VAWC violence against women children RA 9262 protection order": [
        "vawc", "pagpangulata", "binugbog", "sinasaktan", "sinaktan", "pananakit", "nananakit",
        "pagpang-abuso", "pang-aabuso", "abuso sa babaye", "abuso sa babae", "abuso",
        "pagpanghulga", "gihulga", "asawa", "bana", "bpo", "barangay protection order", "domestic violence",
    ],
    "Safe Spaces Act RA 11313 sexual harassment RA 7877": [
        "safe spaces", "catcalling", "bastos", "sipol", "bawal bastos", "harassment", "sexual harassment",
    ],
    "child protection RA 7610 juvenile justice RA 9344 child labor RA 9231": [
        "child protection", "child abuse", "child labor", "menor de edad", "kabataan",
        "pang-aabuso sa bata", "trabaho ng bata", "juvenile", "cicl",
    ],
    "theft robbery Revised Penal Code Article 293 Article 308": [
        "theft", "robbery", "nakaw", "ninakaw", "ninakawan", "nagnakaw", "holdap", "holdup",
        "kawat", "gikawatan", "snatch", "nanakawan",
    ],
    "solid waste management illegal dumping RA 9003 ordinance 5445 sanitation": [
        "solid waste", "basura", "illegal dumping", "paglabay og basura", "tapon ng basura",
        "nagtatapon ng basura", "segregation", "sanitation", "kalinisan", "kanal", "septic",
    ],
    "Clean Air Act RA 8749 Clean Water Act RA 9275": [
        "clean air", "usok", "polusyon sa hangin", "clean water", "polusyon sa tubig", "sunog ng basura",
    ],
    "disaster risk reduction DRRM RA 10121 Fire Code RA 9514": [
        "drrm", "disaster", "bagyo", "baha", "lindol", "linog", "sakuna", "kalamidad",
        "evacuation", "sunog", "fire code", "fire prevention", "bumbero",
    ],
    "Universal Health Care RA 11223 PhilHealth Barangay Health Workers RA 7883": [
        "philhealth", "universal health care", "kalusugan", "health center", "barangay health worker", "bhw",
    ],
    "First Time Jobseekers Assistance Act RA 11261": [
        "first time jobseeker", "first-time jobseeker", "unang trabaho", "fresh grad", "libreng clearance", "jobseeker",
    ],
    "Dangerous Drugs Act RA 9165": [
        "droga", "shabu", "marijuana", "dangerous drugs", "illegal drugs", "drug abuse",
    ],
    "Data Privacy Act RA 10173 Cybercrime RA 10175 Anti-Photo Video Voyeurism RA 9995": [
        "data privacy", "personal na impormasyon", "cybercrime", "online scam", "scam", "voyeurism",
        "private video", "hubo", "litrato nang walang pahintulot",
    ],
    "Consumer Act RA 7394": [
        "consumer", "mamimili", "refund", "depektibo", "mapanlinlang", "overpricing",
    ],
    "Anti-Rabies Act RA 9482 Animal Welfare RA 8485": [
        "rabies", "kagat ng aso", "aso", "iro", "paak sa iro", "animal welfare", "hayop",
    ],
    "Ease of Doing Business RA 11032 Anti-Red Tape Citizen Charter": [
        "red tape", "mabagal na serbisyo", "citizen charter", "citizen's charter", "ease of doing business",
    ],
}


def get_official_term(variant: str) -> str:
    """Returns the official term if the variant is recognized."""
    normalized_variant = variant.lower().strip()
    for official, variants in BARANGAY_TERMINOLOGY.items():
        if normalized_variant == official or normalized_variant in variants:
            return official
    return normalized_variant


def get_expanded_official_terms(query: str) -> List[str]:
    """Return ONLY the matched official English/legal expansion phrases for a query."""
    lowered = (query or "").lower()
    additions: List[str] = []
    seen: Set[str] = set()
    for official, variants in BARANGAY_TERMINOLOGY.items():
        for variant in variants:
            if variant in lowered:
                if official not in seen:
                    additions.append(official)
                    seen.add(official)
                break
    return additions


def expand_query_terms(query: str) -> str:
    """
    Expands a raw query by appending English/Official equivalents
    if a Tagalog or Cebuano/Bisaya term is detected. This assists Hybrid Search.
    """
    words = query.lower().split()
    expanded_set: Set[str] = set(words)
    additions: List[str] = []

    for official in get_expanded_official_terms(query):
        if official.lower() not in expanded_set:
            additions.append(official)
            expanded_set.add(official.lower())
    return " ".join([query, *additions]).strip()
