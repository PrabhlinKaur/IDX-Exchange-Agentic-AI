from pathlib import Path

SOURCES_DIR = Path(__file__).parent / "sources"


def load_documents() -> list[dict]:
    """Load Markdown and text documents from the sources folder."""

    documents = []

    for file_path in SOURCES_DIR.iterdir():
        if file_path.suffix.lower() in [".md", ".txt"]:
            content = file_path.read_text(encoding="utf-8")

            documents.append({"title": file_path.stem, "content": content})

    return documents
