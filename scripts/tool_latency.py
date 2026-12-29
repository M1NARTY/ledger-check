"""Summarize reported wall times from explicitly supplied Codex JSONL logs."""
import argparse
from collections import defaultdict
import json
import math
from pathlib import Path
import re
import statistics

WALL_TIME = re.compile(r"^Wall time ([\d.]+) seconds", re.MULTILINE)


def output_text(output):
    if isinstance(output, str):
        return output
    if isinstance(output, list):
        return "\n".join(output_text(block) for block in output)
    if isinstance(output, dict):
        return output_text(output.get("text", ""))
    return ""


def summarize(paths):
    samples = defaultdict(list)
    untimed = 0
    malformed = 0
    for path in paths:
        names = {}
        with Path(path).open(encoding="utf-8") as log:
            for line in log:
                try:
                    event = json.loads(line)
                    payload = event.get("payload", {})
                    kind = payload.get("type")
                    if kind in ("custom_tool_call", "function_call"):
                        names[payload.get("call_id")] = payload.get("name", "unknown")
                    elif kind in ("custom_tool_call_output", "function_call_output"):
                        output = payload.get("output", "")
                        match = WALL_TIME.search(output_text(output))
                        if match:
                            samples[names.get(payload.get("call_id"), "unknown")].append(float(match[1]))
                        else:
                            untimed += 1
                except (ValueError, AttributeError, TypeError):
                    malformed += 1
    return samples, untimed, malformed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("logs", nargs="+", type=Path)
    args = parser.parse_args()
    try:
        samples, untimed, malformed = summarize(args.logs)
    except OSError as error:
        parser.error(str(error))
    for name, values in sorted(samples.items(), key=lambda item: -sum(item[1])):
        ordered = sorted(values)
        p95 = ordered[math.ceil(len(ordered) * 0.95) - 1]
        print(f"{name}: count={len(values)} sum={sum(values):.2f}s "
              f"median={statistics.median(values):.2f}s p95={p95:.2f}s max={max(values):.2f}s")
    print(f"Untimed outputs: {untimed}; malformed lines: {malformed}")
    print("Sums may overlap and exclude unreported waits, model time, and user approval time.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
