import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

from document_indexer import generate_document_embedding


def retrieve(query: str, index: list[dict], top_k: int = 4) -> list[dict]:
    """Retrieve the most relevant document chunks for a query."""

    if not index:
        return []

    query_embedding = generate_query_embedding(query)

    scored = []

    for doc in index:
        score = cosine_similarity(
            np.array(query_embedding).reshape(1, -1),
            np.array(doc["embedding"]).reshape(1, -1),
        )[0][0]

        scored.append((doc, float(score)))

    scored.sort(key=lambda item: item[1], reverse=True)

    return [{**doc, "similarity": score} for doc, score in scored[:top_k]]


def generate_query_embedding(query: str) -> list[float]:
    """Generate an embedding specifically for a search query."""

    from google import genai
    from google.genai import types
    import os

    client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

    response = client.models.embed_content(
        model="gemini-embedding-001",
        contents=query,
        config=types.EmbedContentConfig(
            task_type="RETRIEVAL_QUERY", output_dimensionality=768
        ),
    )

    return response.embeddings[0].values
