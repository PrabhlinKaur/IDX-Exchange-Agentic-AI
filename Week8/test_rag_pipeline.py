from index_storage import load_index
from document_retriever import retrieve
from answer_builder import build_context


def test_rag_query(query: str):
    """Retrieve relevant chunks and build source-attributed context."""

    index = load_index()

    if not index:
        print("No document index found.")
        return

    results = retrieve(query, index, top_k=4)

    print("\nQuestion:", query)
    print("\nRetrieved chunks:", len(results))
    print("\nGrounded context:")
    print(build_context(results))


if __name__ == "__main__":
    test_rag_query("What does DOM mean?")
