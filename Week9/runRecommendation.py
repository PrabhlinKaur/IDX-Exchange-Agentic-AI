import json
import sys
from pathlib import Path

# Locate the existing Week7 recommendation engine.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
WEEK7_PATH = PROJECT_ROOT / "Week7"

sys.path.insert(0, str(WEEK7_PATH))

from recommendation_engine import recommend_properties


def main():
    if len(sys.argv) < 2:
        print("Usage: runRecommendation.py LISTING_ID", file=sys.stderr)
        sys.exit(1)

    listing_id = sys.argv[1]

    try:
        recommendations = recommend_properties(listing_id, top_n=5)
        print(json.dumps(recommendations, default=str))
    except Exception as error:
        print(f"Recommendation error: {error}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
