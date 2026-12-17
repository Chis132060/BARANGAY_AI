import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services.ai.conversational_scope import match_conversational_scope
from services.ai.language.terminology import expand_query_terms
from services.ai.retrieval.hybrid_search import HybridRetriever


def test_capabilities_queries_in_cebuano_tagalog_and_english():
    ceb = match_conversational_scope("Unsay kaya nimo buhaton", selected_language="tgl")
    assert ceb is not None
    assert ceb.kind == "CAPABILITIES"
    assert ceb.language == "ceb"
    assert ceb.status == "PASS"
    assert "Barangay Tandang Sora" in ceb.answer
    assert "DSWD AICS" in ceb.answer

    tgl = match_conversational_scope("anong makakaya mong gawin", selected_language="tgl")
    assert tgl is not None
    assert tgl.kind == "CAPABILITIES"
    assert tgl.language == "tgl"
    assert "Barangay Tandang Sora" in tgl.answer

    en = match_conversational_scope("What can you do?", selected_language="en")
    assert en is not None
    assert en.kind == "CAPABILITIES"
    assert en.language == "en"
    assert "Barangay Tandang Sora" in en.answer


def test_pure_greetings_and_gratitude_do_not_intercept_real_questions():
    greet = match_conversational_scope("Maayong buntag Ate Sora!", selected_language="tgl")
    assert greet is not None and greet.kind == "GREETING" and greet.language == "ceb"

    thanks = match_conversational_scope("Maraming salamat po Ate Sora", selected_language="tgl")
    assert thanks is not None and thanks.kind == "GRATITUDE" and thanks.language == "tgl"

    # Real in-field questions starting with greeting words MUST pass through to RAG!
    assert match_conversational_scope("Hi Ate Sora, ano ang benefits ng senior citizen sa RA 9994?", "tgl") is None
    assert match_conversational_scope("Salamat, paano naman humingi ng burial assistance sa DSWD?", "tgl") is None
    assert match_conversational_scope("Unsa ang kalainan sa theft ug robbery?", "ceb") is None


def test_out_of_field_requests_are_politely_declined_strictly_within_scope():
    coding = match_conversational_scope("Write a python script to scrape a website", selected_language="en")
    assert coding is not None and coding.kind == "OUT_OF_FIELD" and coding.status == "OUT_OF_SCOPE"

    recipe = match_conversational_scope("Paano magluto ng adobo recipe?", selected_language="tgl")
    assert recipe is not None and recipe.kind == "OUT_OF_FIELD" and recipe.status == "OUT_OF_SCOPE"

    lotto = match_conversational_scope("Hatagi ko og swertres lotto number karon", selected_language="ceb")
    assert lotto is not None and lotto.kind == "OUT_OF_FIELD" and lotto.language == "ceb"


def test_everyday_resident_terminology_expands_into_or_lexical_queries():
    q1 = "Ninakawan ako ng cellphone, anong batas ito?"
    exp1 = expand_query_terms(q1)
    assert "theft" in exp1.lower() and "robbery" in exp1.lower()
    kws1 = HybridRetriever.keyword_queries(q1, exp1)
    assert any("theft OR robbery" in k for k in kws1)

    q2 = "Nakagat ng aso ang anak ko, may batas ba tungkol sa rabies?"
    exp2 = expand_query_terms(q2)
    assert "RA 9482" in exp2
    kws2 = HybridRetriever.keyword_queries(q2, exp2)
    assert any("RA 9482" in k for k in kws2)

    q3 = "Gusto ko magreklamo sa maingay naming kapitbahay sa lupon"
    exp3 = expand_query_terms(q3)
    assert "katarungang pambarangay" in exp3.lower()
