"""Counter and HTTP tests with generated data. No PLC package required."""
import http.client
import json
import threading
import unittest
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from tempfile import TemporaryDirectory
from pathlib import Path

from plc.__main__ import EXAMPLE, dashboard
from plc.monitor import Monitor, Reading, Settings


class SampleTests(unittest.TestCase):
    def setUp(self):
        self.cfg = replace(Settings.load(EXAMPLE), poll_seconds=1, window_seconds=2)
        self.m = Monitor(self.cfg)
        self.start = datetime.now(timezone.utc)
        self.put(0, 1000, 10)

    def put(self, sec, n, r, age=0, skew=0):
        now = self.start + timedelta(seconds=sec)
        source = now - timedelta(seconds=age)
        self.m.accept(Reading(n, r, source, source - timedelta(seconds=skew)), now=now, tick=sec)
        return self.m.snapshot()

    def test_deltas_do_not_count_lifetime_totals_or_duplicate_reads(self):
        self.assertFalse(self.m.snapshot()["rows"])
        self.put(1, 1050, 12)
        state = self.put(2, 1100, 14)
        self.assertEqual((state["rows"][0]["n"], state["rows"][0]["r"]), (100, 4))
        self.put(3, 1100, 14)
        rows = self.put(4, 1100, 14)["rows"]
        self.assertEqual(len(rows), 2)
        self.assertEqual((rows[0]["n"], rows[0]["r"]), (0, 0))

    def test_reject_invalid_counts_and_gaps(self):
        for sample in [(1, 0, 1), (1, 1101, 11), (1, 1001, 12), (1, 123.0, 10),
                       (1, True, False), (1, 1100, 9), (1, 0, 0), (8, 1020, 10)]:
            with self.subTest(sample=sample):
                self.m = Monitor(self.cfg)
                self.put(0, 1000, 10)
                state = self.put(*sample)
                self.assertEqual(state["status"], "gap")
                self.assertIsNone(state["current"])
                self.assertFalse(state["rows"])

    def test_incomplete_window_never_spans_reset(self):
        self.put(1, 1088, 13)
        self.put(2, 0, 0)
        self.put(3, 20, 2)
        self.put(4, 28, 2)
        state = self.put(5, 33, 3)
        self.assertEqual(state["gaps"], 1)
        self.assertEqual((state["rows"][0]["n"], state["rows"][0]["r"]), (13, 1))

    def test_timestamp_validation(self):
        for age, skew in [(21, 0), (-10, 0), (0, 5), (2, 0), (1, 0)]:
            self.m = Monitor(self.cfg)
            self.put(0, 1000, 10)
            self.assertEqual(self.put(1, 1010, 11, age, skew)["status"], "gap")
        self.m.accept(Reading(4, 1, None, None))
        self.assertEqual(self.m.snapshot()["status"], "gap")

    def test_history_bound(self):
        for i in range(1, 101):
            self.put(i, 1000+i, 10)
        self.assertEqual(len(self.m.snapshot()["rows"]), 24)

    def test_invalid_settings(self):
        for field in ({"endpoint": "opc.tcp://someone:secret@localhost:4840/"},
                      {"username": ""}, {"max_age_seconds": 0}, {"poll_seconds": 3},
                      {"inspected_node": self.cfg.rejected_node}, {"baseline_percent": 3}):
            with self.assertRaises(ValueError):
                replace(self.cfg, **field)
        with TemporaryDirectory() as tmp:
            f = Path(tmp) / "invalid.json"
            f.write_text(json.dumps(dict(self.cfg.__dict__, password="forbidden")))
            with self.assertRaises(ValueError):
                Settings.load(f)

    def test_http_only_serves_allowlist_on_loopback(self):
        srv = dashboard(self.m, 0)
        self.assertEqual(srv.server_address[0], "127.0.0.1")
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            for path, method, headers, status in [
                ("/api/station", "GET", {}, 200), ("/", "GET", {}, 200),
                ("/api/station", "POST", {}, 501), ("/station.example.json", "GET", {}, 404),
                ("/api/station", "GET", {"Host": "example.invalid"}, 403),
                ("/iqmrs", "GET", {}, 404), ("/api/simulator", "GET", {}, 404),
                ("/../client.pem", "GET", {}, 404)
            ]:
                client = http.client.HTTPConnection(*srv.server_address, timeout=2)
                client.request(method, path, headers=headers)
                result = client.getresponse()
                self.assertEqual(result.status, status)
                response = result.read().decode()
                if status == 200:
                    self.assertNotIn(self.cfg.endpoint, response)
                    self.assertNotIn(self.cfg.username, response)
                    self.assertNotIn(self.cfg.inspected_node, response)
                    self.assertEqual(result.getheader("Cache-Control"), "no-store")
                client.close()
        finally:
            srv.shutdown()
            srv.server_close()
