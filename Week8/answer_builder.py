def build_context(results: list[dict]) -> str:
    """Build a context string from retrieved document chunks."""

    if not results:
        return "No relevant information found in the knowledge base."

    context_parts = []

    for i, result in enumerate(results, start=1):
        source = result["source"]
        chunk = result["chunk"]
        similarity = result["similarity"]

        context_parts.append(
            f"[Source {i}: {source} | Similarity: {similarity:.4f}]\n{chunk}"
        )

    return "\n\n".join(context_parts)


def build_answer_prompt(question: str, results: list[dict]) -> str:
    """Build a prompt for a grounded RAG answer."""

    context = build_context(results)

    return f"""
You are a real estate data analyst assistant.

Answer the user's question using only the information
provided in the context below.

Instructions:
- Use only the provided context.
- Do not invent facts or assumptions.
- If the context does not contain the answer, say:
  "I could not find this information in the knowledge base."
- Keep the answer clear and concise.
- Mention the source when appropriate.

Context:
{context}

Question:
{question}

Answer:
"""
