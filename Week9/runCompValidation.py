import json
import sys

from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT / "Week7"))

from comparable_sales import validate_with_comps


def main():
    if len(sys.argv) != 5:
        print("Usage: runCompValidation.py CITY SQFT PRICE PROPERTY_TYPE", file=sys.stderr)
        sys.exit(1)

    city, sqft, price, property_type = sys.argv[1:]

    try:
        result = validate_with_comps(
            city,
            float(sqft),
            float(price),
            property_type,
        )
        print(json.dumps(result, default=str))
    except Exception as error:
        print(f"Comparable validation error: {error}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
