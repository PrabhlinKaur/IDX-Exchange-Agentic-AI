import json
import math
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

# Use the project-local Gemini configuration when the parent process has not
# already supplied it.  Existing environment variables remain authoritative.
load_dotenv(Path(__file__).parent.parent / "Week6" / ".env", override=False)

from google import genai
from google.genai import types
from db_connection import get_connection
from similarity_scoring import calculate_similarity_score
from comparable_sales import validate_with_comps


EMBEDDINGS_PATH = Path(__file__).parent.parent / "Week6" / "listing_embeddings.json"
EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_DIMENSIONS = 768
_DIAGNOSTIC_SINK = None


class EmbeddingValidationError(ValueError):
    """Raised when Gemini does not return one valid 768-value vector."""

    def __init__(self, reason, observed_dimension=None):
        super().__init__("Gemini embedding response validation failed.")
        self.reason = reason
        self.observed_dimension = observed_dimension


def validate_embedding_values(values):
    """Return (is_valid, reason, observed_dimension) without changing values."""

    if values is None:
        return False, "missing_values", None
    if not isinstance(values, (list, tuple)):
        return False, "values_not_a_vector", None

    observed_dimension = len(values)
    if observed_dimension == 0:
        return False, "empty_values", 0
    if observed_dimension != EMBEDDING_DIMENSIONS:
        return False, "invalid_dimension", observed_dimension
    if not all(
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        for value in values
    ):
        return False, "non_numeric_or_non_finite_value", observed_dimension

    return True, None, observed_dimension


def set_diagnostic_sink(sink):
    """Install a test-only diagnostic sink; pass None to restore default logging."""

    global _DIAGNOSTIC_SINK
    _DIAGNOSTIC_SINK = sink


def classify_error(error):
    """Classify an error without returning its message or sensitive details."""

    error_type = type(error).__name__.lower()
    error_module = type(error).__module__.lower()
    safe_text = str(error).lower()

    if "quota" in safe_text or "429" in safe_text:
        return "quota"
    if any(
        token in safe_text
        for token in ("api key", "api_key", "authentication", "unauthorized")
    ):
        return "authentication"
    if "mysql" in error_module or "database" in error_type:
        return "database"
    if isinstance(error, (TimeoutError, ConnectionError)) or any(
        token in safe_text for token in ("timeout", "connection", "network", "dns")
    ):
        return "network"
    if isinstance(error, (ImportError, ModuleNotFoundError)):
        return "dependency"
    return "application_logic"


def emit_diagnostic(stage, success, error=None, exit_code=None, **safe_fields):
    """Emit only opt-in, privacy-safe recommendation diagnostics."""

    event = {
        "stage": stage,
        "status": "success" if success else "failure",
        "exception_type": type(error).__name__ if error else None,
        "category": classify_error(error) if error else None,
        "exit_code": exit_code,
        **safe_fields,
    }

    if _DIAGNOSTIC_SINK is not None:
        _DIAGNOSTIC_SINK(event)
    elif os.getenv("IDX_RECOMMENDATION_DIAGNOSTICS") == "1":
        print(json.dumps(event, sort_keys=True), file=sys.stderr)


def load_embeddings():
    """Load saved Week 6 property embeddings."""

    with open(EMBEDDINGS_PATH, "r", encoding="utf-8") as file:
        properties = json.load(file)

    valid_embeddings = {}
    invalid_count = 0

    for item in properties:
        if not isinstance(item, dict) or item.get("listing_id") is None:
            invalid_count += 1
            continue

        valid, _reason, _observed_dimension = validate_embedding_values(
            item.get("embedding")
        )
        if not valid:
            invalid_count += 1
            continue

        valid_embeddings[str(item["listing_id"])] = item

    emit_diagnostic(
        "stored_embedding_validation",
        True,
        total_count=len(properties),
        valid_count=len(valid_embeddings),
        invalid_count=invalid_count,
    )
    return valid_embeddings


def get_property(listing_id):
    """Retrieve one active property from MySQL."""

    connection = get_connection()
    cursor = connection.cursor(dictionary=True)

    try:
        query = """
            SELECT
                L_ListingID,
                L_Type_,
                L_City,
                L_Keyword2,
                LM_Dec_3,
                LM_Int2_3,
                YearBuilt,
                L_SystemPrice,
                L_Remarks
            FROM rets_property
            WHERE L_ListingID = %s
              AND L_Status = 'Active'
        """

        cursor.execute(query, (listing_id,))
        return cursor.fetchone()

    finally:
        cursor.close()
        connection.close()


def create_property_text(property_data):
    """Build the same source text used by the Week 6 listing builder."""

    required_fields = (
        "L_Type_",
        "L_City",
        "L_Keyword2",
        "LM_Dec_3",
        "LM_Int2_3",
        "YearBuilt",
        "L_SystemPrice",
        "L_Remarks",
    )
    if any(
        field not in property_data
        or property_data[field] is None
        or (isinstance(property_data[field], str) and not property_data[field].strip())
        for field in required_fields
    ):
        raise ValueError("Listing data is incomplete for embedding generation.")

    return f"""
    Property Type: {property_data["L_Type_"]}
    City: {property_data["L_City"]}
    Bedrooms: {property_data["L_Keyword2"]}
    Bathrooms: {property_data["LM_Dec_3"]}
    Square Feet: {property_data["LM_Int2_3"]}
    Year Built: {property_data["YearBuilt"]}
    Price: {property_data["L_SystemPrice"]}
    Description: {property_data["L_Remarks"]}
    """.strip()


def generate_missing_target_embedding(property_data):
    """Generate one real target embedding in memory without changing the JSON index."""

    try:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise ValueError("GEMINI_API_KEY is not available.")

        client = genai.Client(api_key=api_key)
        response = client.models.embed_content(
            model=EMBEDDING_MODEL,
            contents=create_property_text(property_data)[:8000],
            config=types.EmbedContentConfig(
                task_type="RETRIEVAL_DOCUMENT",
                output_dimensionality=EMBEDDING_DIMENSIONS,
            ),
        )
        embeddings = getattr(response, "embeddings", None)
        if not embeddings:
            raise EmbeddingValidationError("missing_embeddings")

        values = getattr(embeddings[0], "values", None)
        valid, reason, observed_dimension = validate_embedding_values(values)
        if not valid:
            raise EmbeddingValidationError(
                reason,
                observed_dimension=observed_dimension,
            )

        embedding = list(values)

        emit_diagnostic(
            "embedding_generation",
            True,
            embedding_dimension=len(embedding),
        )
        return embedding
    except Exception as error:
        emit_diagnostic(
            "embedding_generation",
            False,
            error=error,
            validation_reason=getattr(error, "reason", None),
            observed_dimension=getattr(error, "observed_dimension", None),
        )
        raise


def get_active_candidates(listing_ids, target_id):
    """Retrieve active properties that have saved embeddings."""

    connection = get_connection()
    cursor = connection.cursor(dictionary=True)

    try:
        placeholders = ", ".join(["%s"] * len(listing_ids))

        query = f"""
            SELECT
                L_ListingID,
                L_Type_,
                L_City,
                L_Keyword2,
                LM_Dec_3,
                LM_Int2_3,
                L_SystemPrice,
                L_Remarks
            FROM rets_property
            WHERE L_ListingID IN ({placeholders})
              AND L_ListingID != %s
              AND L_Status = 'Active'
        """

        cursor.execute(query, tuple(listing_ids) + (target_id,))

        return cursor.fetchall()

    finally:
        cursor.close()
        connection.close()


def recommend_properties(listing_id, top_n=5):
    """Recommend similar active properties using hybrid scoring."""

    embeddings = load_embeddings()

    target_id = str(listing_id)

    try:
        target = get_property(listing_id)
    except Exception as error:
        emit_diagnostic("target_listing_lookup", False, error=error)
        raise

    if not target:
        error = ValueError("Active listing was not found")
        emit_diagnostic("target_listing_lookup", False, error=error)
        raise error

    emit_diagnostic("target_listing_lookup", True, found=True)

    embedding_present = target_id in embeddings
    emit_diagnostic(
        "missing_embedding_detection",
        True,
        embedding_present=embedding_present,
    )

    if embedding_present:
        target_embedding = embeddings[target_id]["embedding"]
    else:
        target_embedding = generate_missing_target_embedding(target)

    try:
        candidates = get_active_candidates(list(embeddings.keys()), listing_id)
        emit_diagnostic(
            "candidate_listing_retrieval",
            True,
            candidate_count=len(candidates),
        )
    except Exception as error:
        emit_diagnostic("candidate_listing_retrieval", False, error=error)
        raise

    recommendations = []

    try:
        for candidate in candidates:
            candidate_id = str(candidate["L_ListingID"])

            candidate_embedding = embeddings[candidate_id]["embedding"]

            score = calculate_similarity_score(
                target, candidate, target_embedding, candidate_embedding
            )

            recommendations.append(
                {
                    "listing_id": candidate["L_ListingID"],
                    "similarity_score": score,
                    "property_type": candidate["L_Type_"],
                    "city": candidate["L_City"],
                    "bedrooms": candidate["L_Keyword2"],
                    "bathrooms": candidate["LM_Dec_3"],
                    "square_feet": candidate["LM_Int2_3"],
                    "price": candidate["L_SystemPrice"],
                    "description": candidate["L_Remarks"],
                }
            )
        emit_diagnostic(
            "recommendation_scoring",
            True,
            recommendation_count=len(recommendations),
        )
    except Exception as error:
        emit_diagnostic("recommendation_scoring", False, error=error)
        raise

    recommendations.sort(key=lambda item: item["similarity_score"], reverse=True)

    top_results = recommendations[:top_n]

    validated_count = 0
    try:
        for result in top_results:
            if result["city"] and result["square_feet"] and result["price"]:
                result["price_assessment"] = validate_with_comps(
                    result["city"],
                    float(result["square_feet"]),
                    float(result["price"]),
                    result["property_type"],
                )
                if (
                    result["price_assessment"].get("comp_price") is not None
                    and result["price_assessment"].get("comp_count", 0) > 0
                ):
                    validated_count += 1
            else:
                result["price_assessment"] = {
                    "message": "Insufficient property information for comparison."
                }
        emit_diagnostic(
            "comparable_sales_validation",
            True,
            validated_count=validated_count,
            recommendation_count=len(top_results),
        )
    except Exception as error:
        emit_diagnostic("comparable_sales_validation", False, error=error)
        raise

    return top_results
