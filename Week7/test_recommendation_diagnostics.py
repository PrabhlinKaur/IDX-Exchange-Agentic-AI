import sys
import types
import json
import tempfile
from pathlib import Path
from unittest.mock import patch


fake_db = types.ModuleType("db_connection")
fake_db.get_connection = lambda: None
sys.modules["db_connection"] = fake_db
sys.path.insert(0, str(Path(__file__).parent))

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
    "L_Remarks": "target",
}

CANDIDATE = {
    "L_ListingID": "candidate",
    "L_Type_": "SingleFamilyResidence",
    "L_City": "Irvine",
    "L_Keyword2": 3,
    "LM_Dec_3": 2.0,
    "LM_Int2_3": 1750,
    "L_SystemPrice": 875000,
    "L_Remarks": "candidate",
}


def test_success_diagnostics_cover_all_engine_stages():
    events = []
    engine.set_diagnostic_sink(events.append)
    try:
        class FakeModels:
            @staticmethod
            def embed_content(**_kwargs):
                return types.SimpleNamespace(embeddings=[types.SimpleNamespace(values=[0.1] * 768)])

        class FakeClient:
            models = FakeModels()

        with patch.object(engine, "load_embeddings", return_value={"candidate": {"embedding": [0.2] * 768}}), \
             patch.object(engine, "get_property", return_value=TARGET), \
             patch.object(engine, "get_active_candidates", return_value=[CANDIDATE]), \
             patch.object(engine.os, "getenv", return_value="test-key"), \
             patch.object(engine.genai, "Client", return_value=FakeClient()), \
             patch.object(engine, "calculate_similarity_score", return_value=77.5), \
             patch.object(engine, "validate_with_comps", return_value={"comp_price": 880000, "comp_count": 3}):
            results = engine.recommend_properties("target", top_n=1)
    finally:
        engine.set_diagnostic_sink(None)

    assert results
    assert [event["stage"] for event in events] == [
        "target_listing_lookup",
        "missing_embedding_detection",
        "embedding_generation",
        "candidate_listing_retrieval",
        "recommendation_scoring",
        "comparable_sales_validation",
    ]
    assert all(event["status"] == "success" for event in events)
    assert events[1]["embedding_present"] is False


def test_embedding_failure_is_diagnosed_without_replacing_fallback_behavior():
    events = []
    engine.set_diagnostic_sink(events.append)
    try:
        with patch.object(engine, "load_embeddings", return_value={}), \
             patch.object(engine, "get_property", return_value=TARGET), \
             patch.object(engine.os, "getenv", return_value=None):
            try:
                engine.recommend_properties("target", top_n=1)
            except ValueError:
                pass
            else:
                raise AssertionError("expected recommendation failure")
    finally:
        engine.set_diagnostic_sink(None)

    failure = events[-1]
    assert failure["stage"] == "embedding_generation"
    assert failure["status"] == "failure"
    assert failure["exception_type"] == "ValueError"
    assert failure["category"] == "authentication"
    assert "private detail" not in str(events)


def test_missing_api_key_value_error_is_classified_as_authentication():
    events = []
    engine.set_diagnostic_sink(events.append)
    try:
        with patch.object(engine.os, "getenv", return_value=None):
            try:
                engine.generate_missing_target_embedding(TARGET)
            except ValueError as error:
                assert str(error) == "GEMINI_API_KEY is not available."
            else:
                raise AssertionError("expected missing-key ValueError")
    finally:
        engine.set_diagnostic_sink(None)

    failure = events[-1]
    assert failure["category"] == "authentication"
    assert failure["exception_type"] == "ValueError"


def test_client_construction_value_error_is_diagnosed_separately():
    events = []
    engine.set_diagnostic_sink(events.append)
    try:
        with patch.object(engine.os, "getenv", return_value="test-key"), \
             patch.object(engine.genai, "Client", side_effect=ValueError("client configuration conflict")):
            try:
                engine.generate_missing_target_embedding(TARGET)
            except ValueError:
                pass
            else:
                raise AssertionError("expected client-construction ValueError")
    finally:
        engine.set_diagnostic_sink(None)

    failure = events[-1]
    assert failure["category"] == "application_logic"
    assert failure["validation_reason"] is None


def test_embedding_api_value_error_is_diagnosed_separately():
    class FakeModels:
        @staticmethod
        def embed_content(**_kwargs):
            raise ValueError("mock embedding-call validation failure")

    class FakeClient:
        models = FakeModels()

    events = []
    engine.set_diagnostic_sink(events.append)
    try:
        with patch.object(engine.os, "getenv", return_value="test-key"), \
             patch.object(engine.genai, "Client", return_value=FakeClient()):
            try:
                engine.generate_missing_target_embedding(TARGET)
            except ValueError:
                pass
            else:
                raise AssertionError("expected embedding-call ValueError")
    finally:
        engine.set_diagnostic_sink(None)

    failure = events[-1]
    assert failure["category"] == "application_logic"
    assert failure["validation_reason"] is None


def test_missing_listing_data_fails_before_embedding_request():
    incomplete_target = dict(TARGET)
    del incomplete_target["L_Remarks"]
    with patch.object(engine.os, "getenv", return_value="test-key"), \
         patch.object(engine.genai, "Client") as client:
        try:
            engine.generate_missing_target_embedding(incomplete_target)
        except ValueError as error:
            assert str(error) == "Listing data is incomplete for embedding generation."
        else:
            raise AssertionError("incomplete listing data was accepted")

    client.assert_called_once()


def test_valid_embedding_response_requires_exactly_768_numeric_values():
    class FakeModels:
        @staticmethod
        def embed_content(**_kwargs):
            return types.SimpleNamespace(
                embeddings=[types.SimpleNamespace(values=[0.1] * 768)]
            )

    class FakeClient:
        models = FakeModels()

    with patch.object(engine.os, "getenv", return_value="test-key"), \
         patch.object(engine.genai, "Client", return_value=FakeClient()):
        embedding = engine.generate_missing_target_embedding(TARGET)

    assert len(embedding) == 768
    assert all(isinstance(value, float) for value in embedding)


def test_malformed_embedding_responses_fail_without_fabrication():
    malformed_responses = [
        (types.SimpleNamespace(embeddings=[]), "missing_embeddings"),
        (types.SimpleNamespace(embeddings=[types.SimpleNamespace(values=[])]), "empty_values"),
        (types.SimpleNamespace(embeddings=[types.SimpleNamespace(values=[0.1] * 767)]), "invalid_dimension"),
        (types.SimpleNamespace(embeddings=[types.SimpleNamespace(values=[0.1] * 767 + ["bad"])]), "non_numeric_or_non_finite_value"),
        (types.SimpleNamespace(embeddings=[types.SimpleNamespace(values=[0.1] * 767 + [float("inf")])]), "non_numeric_or_non_finite_value"),
    ]

    for response, expected_reason in malformed_responses:
        class FakeModels:
            @staticmethod
            def embed_content(**_kwargs):
                return response

        class FakeClient:
            models = FakeModels()

        with patch.object(engine.os, "getenv", return_value="test-key"), \
             patch.object(engine.genai, "Client", return_value=FakeClient()):
            try:
                engine.generate_missing_target_embedding(TARGET)
            except engine.EmbeddingValidationError as error:
                assert error.reason == expected_reason
            else:
                raise AssertionError("malformed embedding was accepted")


def test_stored_embedding_validation_keeps_only_valid_768_vectors():
    records = [
        {"listing_id": "valid", "embedding": [0.1] * 768},
        {"listing_id": "wrong-length", "embedding": [0.1] * 767},
        {"listing_id": "empty", "embedding": []},
        {"listing_id": "non-numeric", "embedding": [0.1] * 767 + ["bad"]},
        {"listing_id": "non-finite", "embedding": [0.1] * 767 + [float("inf")]},
    ]
    events = []
    engine.set_diagnostic_sink(events.append)
    try:
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json") as file:
            json.dump(records, file)
            file.flush()
            with patch.object(engine, "EMBEDDINGS_PATH", file.name):
                loaded = engine.load_embeddings()
    finally:
        engine.set_diagnostic_sink(None)

    assert list(loaded) == ["valid"]
    validation = next(
        event for event in events
        if event["stage"] == "stored_embedding_validation"
    )
    assert validation["total_count"] == 5
    assert validation["valid_count"] == 1
    assert validation["invalid_count"] == 4


if __name__ == "__main__":
    test_success_diagnostics_cover_all_engine_stages()
    test_embedding_failure_is_diagnosed_without_replacing_fallback_behavior()
    test_valid_embedding_response_requires_exactly_768_numeric_values()
    test_malformed_embedding_responses_fail_without_fabrication()
    test_missing_listing_data_fails_before_embedding_request()
    test_stored_embedding_validation_keeps_only_valid_768_vectors()
    print("PASS: recommendation diagnostic tests.")
