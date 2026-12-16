import contextlib
import io
import json
import runpy
import subprocess
import sys
import types
from pathlib import Path
from unittest.mock import patch

RUNNER = Path(__file__).with_name("runRecommendation.py")


def load_runner():
    namespace = runpy.run_path(str(RUNNER), run_name="recommendation_test_module")
    return namespace["main"], namespace


def fake_engine(recommendation_function):
    module = types.ModuleType("recommendation_engine")

    def emit_diagnostic(stage, success, error=None, exit_code=None, **fields):
        if __import__("os").getenv("IDX_RECOMMENDATION_DIAGNOSTICS") == "1":
            print(
                json.dumps(
                    {
                        "stage": stage,
                        "status": "success" if success else "failure",
                        "exception_type": type(error).__name__ if error else None,
                        "category": "application_logic" if error else None,
                        "exit_code": exit_code,
                        **fields,
                    }
                ),
                file=sys.stderr,
            )

    module.emit_diagnostic = emit_diagnostic
    module.recommend_properties = recommendation_function
    return module


def test_runner_success_records_zero_exit_code():
    main, namespace = load_runner()
    stderr = io.StringIO()
    stdout = io.StringIO()
    with patch.dict("os.environ", {"IDX_RECOMMENDATION_DIAGNOSTICS": "1"}), \
         patch.dict(sys.modules, {"recommendation_engine": fake_engine(lambda *_args, **_kwargs: [{"listing_id": "candidate"}])}), \
         patch.object(sys, "argv", ["runRecommendation.py", "target"]), \
         contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
        main()

    diagnostic = json.loads(stderr.getvalue().strip().splitlines()[-1])
    assert diagnostic["stage"] == "recommendation_subprocess"
    assert diagnostic["status"] == "success"
    assert diagnostic["exit_code"] == 0
    assert json.loads(stdout.getvalue())[0]["listing_id"] == "candidate"


def test_runner_failure_records_one_exit_code_without_raw_error():
    main, namespace = load_runner()
    stderr = io.StringIO()
    with patch.dict("os.environ", {"IDX_RECOMMENDATION_DIAGNOSTICS": "1"}), \
         patch.dict(sys.modules, {"recommendation_engine": fake_engine(lambda *_args, **_kwargs: (_ for _ in ()).throw(ValueError("secret database detail")))}), \
         patch.object(sys, "argv", ["runRecommendation.py", "target"]), \
         contextlib.redirect_stderr(stderr):
        try:
            main()
        except SystemExit as error:
            assert error.code == 1
        else:
            raise AssertionError("expected runner failure")

    output = stderr.getvalue()
    diagnostics = [
        json.loads(line)
        for line in output.splitlines()
        if line.startswith("{")
    ]
    assert diagnostics[0]["stage"] == "recommendation_startup_import"
    diagnostic = diagnostics[-1]
    assert diagnostic["stage"] == "recommendation_subprocess"
    assert diagnostic["status"] == "failure"
    assert diagnostic["exit_code"] == 1
    assert "secret database detail" not in output


def test_actual_child_reports_startup_failure_without_external_dependencies():
    completed = subprocess.run(
        [sys.executable, "-S", str(RUNNER), "target"],
        cwd=RUNNER.parent.parent,
        env={**dict(__import__("os").environ), "IDX_RECOMMENDATION_DIAGNOSTICS": "1"},
        capture_output=True,
        text=True,
        check=False,
    )

    assert completed.returncode == 1
    diagnostic = json.loads(completed.stderr.splitlines()[0])
    assert diagnostic["stage"] == "recommendation_startup_import"
    assert diagnostic["status"] == "failure"
    assert diagnostic["exit_code"] == 1
    assert diagnostic["diagnostics_enabled"] is True
    assert "secret" not in completed.stderr


if __name__ == "__main__":
    test_runner_success_records_zero_exit_code()
    test_runner_failure_records_one_exit_code_without_raw_error()
    test_actual_child_reports_startup_failure_without_external_dependencies()
    print("PASS: recommendation runner diagnostic tests.")
