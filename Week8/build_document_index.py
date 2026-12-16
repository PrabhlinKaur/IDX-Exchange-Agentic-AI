from datetime import datetime
from pathlib import Path
import shutil

from document_loader import load_documents
from document_indexer import index_documents
from index_storage import INDEX_PATH, save_index


def main() -> None:
    documents = load_documents()

    if not documents:
        print("No source documents found; index was not changed.")
        return

    indexed_documents = index_documents(documents)

    if not indexed_documents:
        print("Indexing produced no chunks; index was not changed.")
        return

    indexed_sources = {
        document.get("source") for document in indexed_documents
    }
    required_source = "week9_orchestrator_architecture"

    if required_source not in indexed_sources:
        print(
            f"Required source {required_source!r} was not indexed; "
            "index was not changed."
        )
        return

    backup_path: Path | None = None
    if INDEX_PATH.exists():
        timestamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        backup_path = INDEX_PATH.with_name(
            f"{INDEX_PATH.stem}.backup-{timestamp}{INDEX_PATH.suffix}"
        )
        shutil.copy2(INDEX_PATH, backup_path)
    else:
        print("No existing index was present; no backup was needed.")

    save_index(indexed_documents)

    backup_summary = str(backup_path) if backup_path else "none needed"
    print(
        f"Indexed {len(documents)} documents into "
        f"{len(indexed_documents)} chunks. Backup: {backup_summary}"
    )


if __name__ == "__main__":
    main()
