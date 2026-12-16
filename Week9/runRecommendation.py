import json
import os
import sys
from pathlib import Path

# Locate the existing Week7 recommendation engine.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
WEEK7_PATH = PROJECT_ROOT / "Week7"

sys.path.insert(0, str(WEEK7_PATH))


def emit_startup_diagnostic(status, exception_type=None, category=None, exit_code=None):
    """Emit bootstrap diagnostics before recommendation_engine can be imported."""

    if os.getenv("IDX_RECOMMENDATION_DIAGNOSTICS") != "1":
        return

    print(
        json.dumps(
            {
                "stage": "recommendation_startup_import",
                "status": status,
                "exception_type": exception_type,
                "category": category,
                "exit_code": exit_code,
                "diagnostics_enabled": True,
            },
            sort_keys=True,
        ),
        file=sys.stderr,
    )


def main():
    try:
        from recommendation_engine import emit_diagnostic, recommend_properties
    except Exception as error:
        emit_startup_diagnostic(
            "failure",
            exception_type=type(error).__name__,
            category="dependency" if isinstance(error, (ImportError, ModuleNotFoundError)) else "application_logic",
            exit_code=1,
        )
        print("Recommendation error: recommendation engine failed", file=sys.stderr)
        sys.exit(1)

    emit_diagnostic(
        "recommendation_startup_import",
        True,
        exit_code=0,
        diagnostics_enabled=os.getenv("IDX_RECOMMENDATION_DIAGNOSTICS") == "1",
    )

    if len(sys.argv) < 2:
        print("Usage: runRecommendation.py LISTING_ID", file=sys.stderr)
        emit_diagnostic("recommendation_subprocess", False, exit_code=2)
        sys.exit(1)

    listing_id = sys.argv[1]

    try:
        recommendations = recommend_properties(listing_id, top_n=5)
        print(json.dumps(recommendations, default=str))
        emit_diagnostic(
            "recommendation_subprocess",
            True,
            exit_code=0,
            recommendation_count=len(recommendations),
        )
    except Exception as error:
        emit_diagnostic(
            "recommendation_subprocess",
            False,
            error=error,
            exit_code=1,
        )
        print("Recommendation error: recommendation engine failed", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
