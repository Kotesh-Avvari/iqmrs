"""Validate a pair of cumulative first-pass counters before computing any rate."""
import json
import math
import re
import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Settings:
    station: str
    endpoint: str
    inspected_node: str
    rejected_node: str
    client_uri: str
    client_cert: str
    client_key: str
    server_cert: str
    username: str
    poll_seconds: int
    window_seconds: int
    max_age_seconds: int
    max_skew_seconds: int
    max_delta: int
    minimum_inspections: int
    baseline_percent: float
    critical_percent: float

    @classmethod
    def load(cls, path: Path):
        raw = json.loads(path.read_text(encoding="utf-8-sig"))
        if not isinstance(raw, dict) or raw.keys() != cls.__annotations__.keys():
            raise ValueError("Use exactly the fields in station.example.json.")
        for k in ("client_cert", "server_cert", "client_key"):
            if not isinstance(raw[k], str) or not raw[k].strip():
                raise ValueError("Missing certificate or key path.")
            raw[k] = str((path.parent / raw[k]).resolve())
        return cls(**raw)

    def __post_init__(self):
        for name, kind in self.__annotations__.items():
            v = getattr(self, name)
            if kind is str and (type(v) is not str or not v.strip() or not v.isprintable()):
                raise ValueError(f"Expected a non-empty string for {name}.")
            if kind is int and (type(v) is not int or not 1 <= v <= 2**53 - 1):
                raise ValueError(f"Expected a positive integer for {name}.")
            if kind is float and (type(v) not in (int, float) or not math.isfinite(v)):
                raise ValueError(f"Expected a percentage for {name}.")
        url = urlsplit(self.endpoint)
        if (url.scheme != "opc.tcp" or not url.hostname or not url.port or
                url.username is not None or url.query or url.fragment):
            raise ValueError("Use opc.tcp://host:port/path with no credentials or query.")
        tags = (self.inspected_node, self.rejected_node)
        if tags[0] == tags[1] or not all(re.fullmatch(r"ns=\d+;(s=.+|i=\d+)", t) for t in tags):
            raise ValueError("Provide two distinct numeric or string NodeIds.")
        if not 0 < self.baseline_percent < self.critical_percent <= 100:
            raise ValueError("Check the baseline and critical percentages.")
        if not self.poll_seconds <= self.window_seconds <= 86400:
            raise ValueError("Choose a window no shorter than the poll and at most one day.")


class InvalidSample(ValueError):
    """Only fixed, non-sensitive messages from this class are shown in the UI."""


@dataclass(frozen=True)
class Reading:
    inspected: int
    rejected: int
    total_time: datetime
    reject_time: datetime

    def validate(self, config, now):
        for count in (self.inspected, self.rejected):
            if type(count) is not int or not 0 <= count <= 2**53 - 1:
                raise InvalidSample("Expected non-negative integer counters.")
        if self.rejected > self.inspected:
            raise InvalidSample("Reject total exceeds inspection total.")
        for stamp in (self.total_time, self.reject_time):
            if not isinstance(stamp, datetime) or stamp.tzinfo is None:
                raise InvalidSample("Missing source timestamp.")
            age = (now - stamp).total_seconds()
            if not -config.max_skew_seconds <= age <= config.max_age_seconds:
                raise InvalidSample("Stale or future source timestamp.")
        if abs((self.total_time - self.reject_time).total_seconds()) > config.max_skew_seconds:
            raise InvalidSample("The counter timestamps are too far apart.")


class Monitor:
    """One writer and multiple local browser readers. No plant identifiers in logs."""
    def __init__(self, cfg, simulated=False):
        self.cfg, self.simulated = cfg, simulated
        self.lock = Lock()
        self.rows = deque(maxlen=24)
        self.last_good = self.previous = self.start = None
        self.status, self.message = "waiting", "Waiting for the first valid read."
        self.gaps = 0

    def _discard(self, message):
        if self.status != "gap":
            self.gaps += 1
        self.status, self.message = "gap", message
        self.previous = self.start = None

    def gap(self, message):
        with self.lock:
            self._discard(message)

    def accept(self, reading, *, now=None, tick=None):
        now = now or datetime.now(timezone.utc)
        tick = time.monotonic() if tick is None else tick
        with self.lock:
            try:
                reading.validate(self.cfg, now)
                if self.previous:
                    old, old_tick = self.previous
                    if tick - old_tick > 2 * self.cfg.poll_seconds + 1:
                        raise InvalidSample("Read gap. Incomplete window discarded.")
                    for name, clock in (("inspected", "total_time"), ("rejected", "reject_time")):
                        before, after = getattr(old, clock), getattr(reading, clock)
                        if after < before or (after == before and getattr(reading, name) != getattr(old, name)):
                            raise InvalidSample("Source timestamps did not advance correctly.")
                    n = reading.inspected - old.inspected
                    r = reading.rejected - old.rejected
                    if min(n, r) < 0:
                        raise InvalidSample("Counter reset or rollover. Re-establishing the baseline.")
                    if r > n or n > self.cfg.max_delta:
                        raise InvalidSample("Inconsistent or excessive counter change.")
            except InvalidSample as error:
                self._discard(str(error))
                return
            self.last_good = now.isoformat()
            self.previous = reading, tick
            if self.start is None:
                self.start = reading, tick, self.last_good
                self.status, self.message = "baseline", "Baseline captured. Waiting for the next read."
                return
            self.status, self.message = "reading", "Receiving valid counter pairs."
            base, start_tick, started = self.start
            if tick - start_tick >= self.cfg.window_seconds:
                self.rows.appendleft(dict(start=started, end=self.last_good,
                                          n=reading.inspected - base.inspected,
                                          r=reading.rejected - base.rejected))
                self.start = reading, tick, self.last_good

    def snapshot(self):
        with self.lock:
            c = self.cfg
            current = None
            if self.previous:
                reading, tick = self.previous
                base, start_tick, _ = self.start
                current = dict(inspected=reading.inspected, rejected=reading.rejected,
                               n=reading.inspected - base.inspected, r=reading.rejected - base.rejected,
                               elapsed=int(tick - start_tick))
            return dict(station=c.station, simulated=self.simulated, status=self.status,
                        message=self.message, last_good=self.last_good, gaps=self.gaps,
                        window=c.window_seconds, minimum=c.minimum_inspections,
                        baseline=c.baseline_percent, critical=c.critical_percent,
                        current=current, rows=list(self.rows))
