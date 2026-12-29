import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from tool_latency import summarize


class ToolLatencyTest(unittest.TestCase):
    def test_uses_only_reported_times(self):
        events = [
            {"payload": {"type": "custom_tool_call", "call_id": "a", "name": "exec"}},
            {"payload": {"type": "custom_tool_call_output", "call_id": "a",
                         "output": [{"type": "input_text", "text": "Script completed\nWall time 1.25 seconds\nOutput:\nexample"}]}},
            {"payload": {"type": "function_call_output", "call_id": "b", "output": "untimed"}},
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "session.jsonl"
            path.write_text("\n".join(map(json.dumps, events)) + "\ninvalid\n", encoding="utf-8")
            samples, untimed, malformed = summarize([path])
        self.assertEqual(samples["exec"], [1.25])
        self.assertEqual((untimed, malformed), (1, 1))
