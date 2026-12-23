"""Load a source live, or its last good copy when the source cannot be reached.

The refresh loads thirteen sources and publishes all of them or none, so any
one server having a bad day lost the month. On 2026-12-21 giwmscdnone.gov.np
stopped answering GitHub's runners: four connection attempts, nine and a half
minutes, and twelve healthy sources were thrown away with it.

ingestion/snapshots/raw/ holds each source's raw tables as they last loaded,
in the shape the connector left them after its own guards had passed. With
`--fallback`, a source that is down is loaded from there instead. The copy
keeps its own retrieval date (snapshot.stamp_retrieved), so the site goes on
saying truthfully when that source was last read.

What counts as down is deliberately narrow, because the danger is the opposite
failure -- old figures standing in for a source that has *changed*:

- A fault ingestion/http.py already calls transient, once its retries are
  spent, or a source still going after DEADLINE_SECONDS. httpx's timeouts are
  per read, and a Retry-After is honoured however long it is (Wikidata has
  asked for 1000 seconds), so without a deadline one slow server can use up
  the whole job.
- Everything else still stops the run: a 404, a shape guard, a missing cohort.
  Those say something true about the source, and someone has to read it.
- So does a copy recorded by different connector code, which `replay_source`
  refuses, and so does a source with no copy.

Extraction finishes before anything is written to the warehouse, and only
extraction is under the deadline. A source that fails part-way has therefore
loaded nothing, and the copy replaces every one of its tables or the run fails.

This lives outside snapshot.py because every snapshot's fingerprint covers
that file: editing it would send CI back to the government's servers.
"""

from __future__ import annotations

import logging
import signal
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import dlt

from ingestion import http, snapshot

logger = logging.getLogger(__name__)

#: A live census crawl, the slowest source, takes three to six minutes.
DEADLINE_SECONDS = 15 * 60


class SourceTooSlow(Exception):
    """A source had not finished extracting by its deadline."""


@contextmanager
def deadline(seconds: float) -> Iterator[None]:
    """Raise SourceTooSlow in the main thread, whatever it is blocked on.

    A signal rather than a check between requests: the case that matters is
    one request that never ends. Connectors extract in the main thread.
    """

    def expire(signum: int, frame: Any) -> None:
        raise SourceTooSlow(f"still extracting after {seconds:g} seconds")

    previous = signal.signal(signal.SIGALRM, expire)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)


def outage(exc: BaseException) -> BaseException | None:
    """The network fault or timeout behind `exc`, or None if it is anything else.

    Follows only explicit causes (`raise ... from`), which is how dlt wraps a
    connector's exception. An implicit context can be a fault the connector
    already recovered from before finding something really wrong.
    """
    current: BaseException | None = exc
    while current is not None:
        if isinstance(current, SourceTooSlow) or http._is_transient(current):
            return current
        current = current.__cause__
    return None


def load(
    name: str, source: Any, pipeline: dlt.Pipeline, warehouse: Path, seconds: float
) -> str | None:
    """Load `source()` live; if it is down, load its committed copy.

    Returns None after a live load, or one line saying which copy was used and
    why. Raises whatever extraction raised when there is no outage behind
    it, or no usable copy.
    """
    try:
        with deadline(seconds):
            pipeline.extract(source())
    except Exception as exc:
        fault = outage(exc)
        if fault is None:
            raise
        replay = snapshot.replay_source(name)
        if replay is None:
            logger.error("%s is unavailable and has no usable copy to fall back to", name)
            raise
        # Whatever the failed extraction left behind would otherwise be loaded
        # by the next run() in place of the copy.
        pipeline.drop_pending_packages()
        info = pipeline.run(replay)
        snapshot.stamp_retrieved(name, warehouse, list(info.loads_ids))
        retrieved = snapshot._meta(name)["retrieved_at"][:10]
        reason = " ".join(f"{type(fault).__name__}: {fault}".split())
        return f"{name}, last retrieved {retrieved} ({reason})"
    pipeline.normalize()
    logger.info("%s", pipeline.load())
    return None
