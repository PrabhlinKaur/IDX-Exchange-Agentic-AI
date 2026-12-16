import sys
import types
from unittest.mock import patch


fake_db = types.ModuleType("db_connection")
fake_db.get_connection = lambda: None
sys.modules["db_connection"] = fake_db
sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))

import recommendation_engine as engine


TARGET = {
    "L_ListingID": "target",
    "L_Type_": "SingleFamilyResidence",
    "L_City": "Irvine",
    "L_Keyword2": 3,
    "LM_Dec_3": 2.0,
    "LM_Int2_3": 1800,
    "YearBuilt": 2015,
    "L_SystemPrice": 900000,
    "L_Remarks": "real target listing",
}

CANDIDATE = {
    "L_ListingID": "candidate",
    "L_Type_": "SingleFamilyResidence",
    "L_City": "Irvine",
    "L_Keyword2": 3,
    "LM_Dec_3": 2.0,
    "LM_Int2_3": 1750,
    "L_SystemPrice": 875000,
    "L_Remarks": "real candidate listing",
}


def test_missing_target_embedding_is_generated_in_memory():
    with patch.object(engine, "load_embeddings", return_value={"candidate": {"embedding": [0.2] * 768}}), \
         patch.object(engine, "get_property", return_value=TARGET), \
         patch.object(engine, "get_active_candidates", return_value=[CANDIDATE]), \
         patch.object(engine, "generate_missing_target_embedding", return_value=[0.1]) as generate, \
         patch.object(engine, "calculate_similarity_score", return_value=77.5), \
         patch.object(engine, "validate_with_comps", return_value={"comp_price": 880000, "comp_count": 3}):
        results = engine.recommend_properties("target", top_n=1)

    generate.assert_called_once_with(TARGET)
    assert results[0]["similarity_score"] == 77.5
    assert results[0]["price_assessment"]["comp_count"] == 3


def test_existing_target_embedding_is_reused():
    embeddings = {"target": {"embedding": [0.3] * 768}, "candidate": {"embedding": [0.2] * 768}}
    with patch.object(engine, "load_embeddings", return_value=embeddings), \
         patch.object(engine, "get_property", return_value=TARGET), \
         patch.object(engine, "get_active_candidates", return_value=[CANDIDATE]), \
         patch.object(engine, "generate_missing_target_embedding") as generate, \
         patch.object(engine, "calculate_similarity_score", return_value=82.0), \
         patch.object(engine, "validate_with_comps", return_value={"comp_price": 890000, "comp_count": 4}):
        results = engine.recommend_properties("target", top_n=1)

    generate.assert_not_called()
    assert results[0]["similarity_score"] == 82.0
    assert results[0]["price_assessment"]["comp_count"] == 4


def test_embedding_failure_is_not_replaced_with_fake_results():
    with patch.object(engine, "load_embeddings", return_value={}), \
         patch.object(engine, "get_property", return_value=TARGET), \
         patch.object(engine, "generate_missing_target_embedding", side_effect=RuntimeError("embedding unavailable")):
        try:
            engine.recommend_properties("target", top_n=1)
        except RuntimeError as error:
            assert str(error) == "embedding unavailable"
        else:
            raise AssertionError("missing embedding failure was swallowed")


if __name__ == "__main__":
    test_missing_target_embedding_is_generated_in_memory()
    test_existing_target_embedding_is_reused()
    test_embedding_failure_is_not_replaced_with_fake_results()
    print("PASS: mocked recommendation engine tests.")
