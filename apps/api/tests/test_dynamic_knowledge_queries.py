from services.ai.retrieval.hybrid_search import HybridRetriever
from services.ai.language.terminology import expand_query_terms

def test_future_document_title_can_be_searched_without_question_words():
    assert "Community reading program handbook" in HybridRetriever.keyword_queries("What is Community reading program handbook?")

def test_original_order_and_expansion_are_separate():
    q="Unsa ang clearance sa barangay?"
    expanded=expand_query_terms(q)
    assert expanded.startswith(q)
    queries=HybridRetriever.keyword_queries(q,expanded)
    assert queries[0]==q
    assert expanded in queries or expanded==q

def test_explicit_republic_act_remains_exact():
    assert HybridRetriever.keyword_queries("Republic Act No. 9994") == ["RA 9994"]
