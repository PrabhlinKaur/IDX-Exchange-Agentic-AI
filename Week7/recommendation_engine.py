import json
from pathlib import Path

from db_connection import get_connection
from similarity_scoring import calculate_similarity_score
from comparable_sales import validate_with_comps


EMBEDDINGS_PATH = Path(__file__).parent.parent / "Week6" / "listing_embeddings.json"


def load_embeddings():
    """Load saved Week 6 property embeddings."""

    with open(EMBEDDINGS_PATH, "r", encoding="utf-8") as file:
        properties = json.load(file)

    return {str(item["listing_id"]): item for item in properties}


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

    if target_id not in embeddings:
        raise ValueError(f"No saved embedding found for listing {listing_id}")

    target = get_property(listing_id)

    if not target:
        raise ValueError(f"Active listing {listing_id} was not found")

    candidates = get_active_candidates(list(embeddings.keys()), listing_id)

    target_embedding = embeddings[target_id]["embedding"]

    recommendations = []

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

    recommendations.sort(key=lambda item: item["similarity_score"], reverse=True)

    top_results = recommendations[:top_n]

    for result in top_results:
        if result["city"] and result["square_feet"] and result["price"]:
            result["price_assessment"] = validate_with_comps(
                result["city"],
                float(result["square_feet"]),
                float(result["price"]),
                result["property_type"],
            )
        else:
            result["price_assessment"] = {
                "message": "Insufficient property information for comparison."
            }

    return top_results
