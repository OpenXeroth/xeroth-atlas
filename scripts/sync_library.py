"""Build only navigational indexes and a reviewed source pin for the hosted Atlas catalogue."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas import catalogue_index, formalpedia, reference_index, search_index  # noqa: E402


def build(snapshot, config, out):
    if not formalpedia.HEX.fullmatch(snapshot):
        raise ValueError("Pin the upstream commit")
    # Only the search and navigation indexes survive the build.
    with tempfile.TemporaryDirectory() as tmp:
        scratch = Path(tmp)
        formalpedia.ingest(
            argparse.Namespace(
                snapshot=snapshot, store=scratch, environment=None, one_shard=False
            )
        )
        offsets = scratch / "offsets.sqlite"
        reference_index.offsets(scratch, snapshot, offsets)
        lookup = catalogue_index.build(scratch, snapshot, config, pointers=offsets)
        search = search_index.build(scratch, snapshot, config)
        with sqlite3.connect(scratch / (snapshot + ".sqlite")) as db:
            manifest = json.loads(
                db.execute("SELECT value FROM info WHERE key='manifest'").fetchone()[0]
            )
    reference = dict(
        snapshot=snapshot,
        observed_at=datetime.now(timezone.utc).isoformat(),
        manifest=manifest,
        lookup=lookup,
        search=search,
    )
    out.write_text(json.dumps(reference, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--snapshot", required=True)
    p.add_argument("--config", required=True)
    p.add_argument("--output", type=Path, required=True)
    a = p.parse_args()
    build(a.snapshot, a.config, a.output)
