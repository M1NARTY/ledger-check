"""Run repository checks in one invocation. Python 3.8+."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]


def run_check(task):
    name, command = task
    start = time.perf_counter()
    try:
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        return name, result.returncode, time.perf_counter() - start, result.stdout + result.stderr
    except OSError as error:
        return name, 1, time.perf_counter() - start, str(error)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--suite", choices=("all", "node", "python"), default="all")
    args = parser.parse_args()
    tasks = []
    node_tests = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "tests").glob("*.test.cjs"))
    if args.suite in ("all", "node") and node_tests:
        tasks.append(("node", ["node", "--test", *node_tests]))
    if args.suite in ("all", "python") and list((ROOT / "tests").glob("test_*.py")):
        local_python = ROOT / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
        python = str(local_python) if local_python.exists() else sys.executable
        tasks.append(("python", [python, "-m", "unittest", "discover", "-s", "tests"]))
    if not tasks:
        print("No matching tests found.")
        return 0
    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=len(tasks)) as pool:
        results = list(pool.map(run_check, tasks))
    for name, code, seconds, output in results:
        print(f"{name}: {'PASS' if code == 0 else 'FAIL'} ({seconds:.2f}s)")
        if code:
            print(output)
    print(f"Total elapsed: {time.perf_counter() - start:.2f}s")
    return int(any(code for _, code, _, _ in results))


if __name__ == "__main__":
    sys.exit(main())
