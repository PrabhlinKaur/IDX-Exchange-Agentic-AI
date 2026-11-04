import os
import json
import time
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types

from db_connection import get_connection

# Load Gemini API key
load_dotenv(Path(__file__).parent / ".env")

client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

MODEL = "gemini-embedding-001"


def create_property_text(property_data):
    """Combine property fields into descriptive text."""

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


def generate_embedding(text):
    """Generate a Gemini embedding with automatic retries."""

    clean_text = text.replace("\n", " ").strip()[:8000]

    for attempt in range(5):
        try:
            response = client.models.embed_content(
                model=MODEL,
                contents=clean_text,
                config=types.EmbedContentConfig(
                    task_type="RETRIEVAL_DOCUMENT", output_dimensionality=768
                ),
            )

            time.sleep(1)
            return response.embeddings[0].values

        except Exception as error:
            if "429" in str(error) and attempt < 4:
                wait_time = 45 * (attempt + 1)

                print(f"Gemini rate limit reached. Retrying in {wait_time} seconds...")

                time.sleep(wait_time)
            else:
                raise


def build_listing_embeddings(limit=10):
    """Generate embeddings for a small batch of active listings."""

    connection = get_connection()
    cursor = connection.cursor(dictionary=True)

    try:
        # Load previously embedded listing IDs
        output_path = Path(__file__).parent / "listing_embeddings.json"

        if output_path.exists():
            with open(output_path, "r", encoding="utf-8") as file:
                existing_results = json.load(file)

            existing_ids = [item["listing_id"] for item in existing_results]
        else:
            existing_ids = []

        base_query = """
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
            WHERE L_Status = 'Active'
              AND L_Remarks IS NOT NULL
              AND TRIM(L_Remarks) != ''
        """

        if existing_ids:
            placeholders = ", ".join(["%s"] * len(existing_ids))

            query = base_query + f" AND L_ListingID NOT IN ({placeholders}) LIMIT %s"

            cursor.execute(query, tuple(existing_ids) + (limit,))
        else:
            query = base_query + " LIMIT %s"
            cursor.execute(query, (limit,))
        properties = cursor.fetchall()

        results = []

        for index, property_data in enumerate(properties, start=1):
            print(
                f"Generating embedding {index}/{len(properties)}: "
                f"{property_data['L_ListingID']}"
            )

            property_text = create_property_text(property_data)
            embedding = generate_embedding(property_text)

            results.append(
                {
                    "listing_id": property_data["L_ListingID"],
                    "property_text": property_text,
                    "embedding": embedding,
                }
            )

        output_path = Path(__file__).parent / "listing_embeddings.json"

        # Load previously saved embeddings
        if output_path.exists():
            with open(output_path, "r", encoding="utf-8") as file:
                existing_results = json.load(file)
        else:
            existing_results = []

        # Merge old and new embeddings without duplicate listing IDs
        all_results = {str(item["listing_id"]): item for item in existing_results}

        for item in results:
            all_results[str(item["listing_id"])] = item

        # Save merged embeddings
        with open(output_path, "w", encoding="utf-8") as file:
            json.dump(list(all_results.values()), file)

        print(f"\nSuccessfully generated {len(results)} embeddings!")
        print(f"Total saved listings: {len(all_results)}")
        print(f"Saved to: {output_path}")

    finally:
        cursor.close()
        connection.close()


if __name__ == "__main__":
    build_listing_embeddings(limit=500)
