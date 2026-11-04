import os
import json
from pathlib import Path

import numpy as np
from dotenv import load_dotenv
from google import genai
from google.genai import types
from sklearn.metrics.pairwise import cosine_similarity
from db_connection import get_connection


# Load Gemini API key
load_dotenv(Path(__file__).parent / ".env")

client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

MODEL = "gemini-embedding-001"


def generate_query_embedding(query):
    """Generate an embedding for the user's search."""

    response = client.models.embed_content(
        model=MODEL,
        contents=query,
        config=types.EmbedContentConfig(
            task_type="RETRIEVAL_QUERY", output_dimensionality=768
        ),
    )

    return response.embeddings[0].values


def get_property_details(listing_ids):
    """Retrieve full details for matching active properties."""

    if not listing_ids:
        return {}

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
              AND L_Status = 'Active'
        """

        cursor.execute(query, tuple(listing_ids))
        properties = cursor.fetchall()

        return {str(item["L_ListingID"]): item for item in properties}

    finally:
        cursor.close()
        connection.close()


def semantic_search(user_query, top_n=5):
    """Find the most similar properties using cosine similarity."""

    file_path = Path(__file__).parent / "listing_embeddings.json"

    with open(file_path, "r", encoding="utf-8") as file:
        properties = json.load(file)

    query_embedding = generate_query_embedding(user_query)

    property_embeddings = np.array(
        [property_data["embedding"] for property_data in properties]
    )

    query_vector = np.array(query_embedding).reshape(1, -1)

    similarities = cosine_similarity(query_vector, property_embeddings)[0]

    ranked_indices = np.argsort(similarities)[::-1][:top_n]

    ranked_listing_ids = [properties[index]["listing_id"] for index in ranked_indices]

    property_details = get_property_details(ranked_listing_ids)

    results = []

    for index in ranked_indices:
        listing_id = properties[index]["listing_id"]
        details = property_details.get(str(listing_id))

        if details:
            results.append(
                {
                    "listing_id": listing_id,
                    "similarity_score": round(float(similarities[index]), 4),
                    "property_type": details["L_Type_"],
                    "city": details["L_City"],
                    "bedrooms": details["L_Keyword2"],
                    "bathrooms": details["LM_Dec_3"],
                    "square_feet": details["LM_Int2_3"],
                    "price": details["L_SystemPrice"],
                    "description": details["L_Remarks"],
                }
            )

    return results
