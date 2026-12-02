import json
import os
import sys
from pathlib import Path

from google import genai

PROJECT_ROOT = Path(__file__).resolve().parent.parent
WEEK8_PATH = PROJECT_ROOT / "Week8"

sys.path.insert(0, str(WEEK8_PATH))

from index_storage import load_index
from document_retriever import retrieve
from answer_builder import build_context, build_answer_prompt


def main():
    if len(sys.argv) < 2:
        print("Usage: runRag.py QUESTION", file=sys.stderr)
        sys.exit(1)

    question = " ".join(sys.argv[1:])

    try:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise ValueError("GEMINI_API_KEY is not available.")

        index = load_index()

        if not index:
            raise ValueError("No document index found.")

        results = retrieve(question, index, top_k=4)
        prompt = build_answer_prompt(question, results)

        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
        )

        output = {
            "question": question,
            "retrieved_chunks": len(results),
            "grounded_context": build_context(results),
            "answer_prompt": prompt,
            "answer": response.text or "Gemini returned an empty answer.",
        }

        print(json.dumps(output, default=str))

    except Exception as error:
        print(f"RAG error: {error}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
