"""Resume formal-file retention from a completely restored snapshot on the preservation host."""

import argparse
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas.artifacts import retain  # noqa: E402
from atlas.formalpedia import HEX  # noqa: E402
from atlas.records import canonical  # noqa: E402


def run(args):
    root = Path(args.store)
    if not HEX.fullmatch(args.snapshot):
        raise ValueError("Invalid snapshot")
    with sqlite3.connect(
        f"file:{root / (args.snapshot + '.sqlite')}?mode=ro", uri=True
    ) as db:
        m = json.loads(
            db.execute("SELECT value FROM info WHERE key='manifest'").fetchone()[0]
        )
    eligible = sum(
        e["theorems"] + e["definitions"] + e["solutions"] for e in m["environments"]
    )
    ledger = root / (args.snapshot + "-artifacts.sqlite")

    def state():
        if not ledger.exists():
            return {}
        with sqlite3.connect(ledger) as db:
            return dict(
                db.execute("SELECT status,count(*) FROM receipts GROUP BY status")
            )

    counts = state()
    if sum(counts.values()) < eligible:
        retain(
            argparse.Namespace(
                store=root,
                snapshot=args.snapshot,
                packs=args.packs,
                environment=None,
                limit=None,
                archive=None,
            )
        )
        with sqlite3.connect(ledger) as db:
            db.execute(
                """INSERT INTO receipts SELECT p.path,NULL,0,'missing_from_archive','Listed by the completed export but absent from its source archive' FROM paths p WHERE NOT EXISTS(SELECT 1 FROM receipts r WHERE r.path=p.path)"""
            )
        counts = state()
    if sum(counts.values()) != eligible:
        raise ValueError("Artifact inventory mismatch")
    exceptions = {k: v for k, v in counts.items() if k not in {"packed", "retained"}}
    result = dict(
        snapshot=args.snapshot, eligible=eligible, counts=counts, exceptions=exceptions
    )
    dest = Path(args.packs)
    (dest / "completion.tmp").write_bytes(canonical(result))
    (dest / "completion.tmp").replace(dest / "completion.json")
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ["snapshot", "packs", "store"]:
        p.add_argument("--" + k, required=True)
    print(json.dumps(run(p.parse_args())))
