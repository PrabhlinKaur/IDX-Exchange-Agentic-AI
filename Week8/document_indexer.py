import os
import time
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types

# Reuse the Week6 Gemini API configuration
ENV_PATH = Path(__file__).parent.parent / "Week6" / ".env"
load_dotenv(ENV_PATH)

client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

MODEL = "gemini-embedding-001"


def generate_document_embedding(text: str) -> list[float]:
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


from document_chunker import chunk_text


def index_documents(docs: list[dict]) -> list[dict]:
    """Chunk documents and generate embeddings for each chunk."""

    indexed = []

    for doc in docs:
        chunks = chunk_text(doc["content"])

        for chunk in chunks:
            indexed.append(
                {
                    "source": doc["title"],
                    "chunk": chunk,
                    "embedding": generate_document_embedding(chunk),
                }
            )

    return indexed
