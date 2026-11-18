import json
from pathlib import Path

INDEX_PATH = Path(__file__).parent / "document_index.json"


def save_index(index: list[dict]) -> None:
    """Save indexed document chunks and embeddings to JSON."""

    with open(INDEX_PATH, "w", encoding="utf-8") as file:
        json.dump(index, file, ensure_ascii=False)

    print(f"Saved {len(index)} chunks to {INDEX_PATH}")


def load_index() -> list[dict]:
    """Load previously saved document chunks and embeddings."""

    if not INDEX_PATH.exists():
        return []

    with open(INDEX_PATH, "r", encoding="utf-8") as file:
        return json.load(file)
