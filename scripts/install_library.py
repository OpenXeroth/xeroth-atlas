"""Stage a streamed Formalpedia generation into D1, then activate only reconciled metadata."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]


def lit(v):
    if isinstance(v, bytes):
        return "X'" + v.hex() + "'"
    if v is None:
        return "NULL"
    if isinstance(v, int):
        return str(v)
    return "'" + v.replace("'", "''") + "'"


def main(args):
    snap = args.snapshot
    if not re.fullmatch("[a-f0-9]{40}", snap):
        raise ValueError("Invalid snapshot")
    mode = "--remote" if args.remote else "--local"
    command = [
        str(ROOT / "site/node_modules/.bin/wrangler"),
        "--config",
        str(Path(args.config).resolve()),
        "d1",
        "execute",
        args.binding,
        mode,
    ]

    def execute(*opts):
        for attempt in range(3):
            run = subprocess.run(
                command + list(opts), capture_output=True, text=True, cwd=ROOT / "site"
            )
            if run.returncode == 0:
                return run.stdout
            if attempt == 2:
                raise RuntimeError((run.stderr + run.stdout)[-1800:])
            time.sleep(2**attempt)

    def select(query):
        return json.loads(execute("--command", query, "--json"))[0]["results"]

    execute("--file", str(ROOT / "migrations/library.sql"), "--yes")
    db = sqlite3.connect(
        f"file:{Path(args.store).resolve() / (snap + '.sqlite')}?mode=ro",
        uri=True,
        timeout=120,
    )
    db.execute("pragma mmap_size=536870912")
    db.execute("pragma cache_size=-65536")
    manifest = json.loads(
        db.execute("SELECT value FROM info WHERE key='manifest'").fetchone()[0]
    )
    if not args.environment:
        cat = sqlite3.connect(
            f"file:{Path(args.store).resolve() / 'catalogue.sqlite'}?mode=ro", uri=True
        )
        if not cat.execute(
            "SELECT 1 FROM generations WHERE snapshot=?", (snap,)
        ).fetchone():
            raise ValueError("Generation incomplete")
        cat.close()
    batches = {
        (x["environment"], x["category"], x["first_row"]): x["digest"]
        for x in select("SELECT * FROM library_batches WHERE snapshot=" + lit(snap))
    }

    def send(env, kind, start, segments):
        body = "\n".join(segments)
        h = hashlib.sha256(body.encode()).hexdigest()
        done = batches.get((env, kind, start))
        if done:
            if done != h:
                raise ValueError("Staged batch changed")
            return
        body += (
            "\nINSERT INTO library_batches VALUES("
            + ",".join(map(lit, [snap, env, kind, start, h]))
            + ");"
        )
        with tempfile.NamedTemporaryFile(suffix=".sql", mode="w") as f:
            f.write(body)
            f.flush()
            execute("--file", f.name, "--yes")
        print(env, kind, start, len(body), flush=True)

    for env in manifest["environments"]:
        tag, rev = env["dir"], env["mathlib_rev"]
        if args.environment and tag != args.environment:
            continue
        reads = {
            "items": (
                "SELECT ?,n,?,uid,name,kind,atlas_id,title,body FROM items WHERE env=? ORDER BY n",
                (snap, rev, tag),
            ),
            "solutions": (
                "SELECT ?,s.atlas_id,s.item,s.sid FROM solutions s JOIN items i ON i.n=s.item WHERE i.env=? ORDER BY s.item,s.sid",
                (snap, tag),
            ),
            "edges": (
                "SELECT ?,parent,child,via FROM edges JOIN items i ON i.n=parent WHERE i.env=? ORDER BY parent,child",
                (snap, tag),
            ),
        }
        low, high, total = db.execute(
            "SELECT min(n),max(n),count(*) FROM items WHERE env=?", (tag,)
        ).fetchone()
        if high - low + 1 == total:
            reads = {
                "items": (
                    "SELECT ?,n,?,uid,name,kind,atlas_id,title,body FROM items WHERE n BETWEEN ? AND ? ORDER BY n",
                    (snap, rev, low, high),
                ),
                "solutions": (
                    "SELECT ?,atlas_id,item,sid FROM solutions WHERE item BETWEEN ? AND ? ORDER BY item,sid",
                    (snap, low, high),
                ),
                "edges": (
                    "SELECT ?,parent,child,via FROM edges WHERE parent BETWEEN ? AND ? ORDER BY parent,child",
                    (snap, low, high),
                ),
            }
        counts = {}
        for kind, (query, params) in reads.items():
            seen = 0
            start = 0
            segments = []
            size = 0
            stmt = ""
            prefix = "INSERT INTO library_" + kind + " VALUES"
            for row in db.execute(query, params):
                data = "(" + ",".join(map(lit, row)) + ")"
                if len(data.encode()) > 95000:
                    raise ValueError("Row exceeds D1 SQL upload limit")
                if len((stmt + data).encode()) > 90000:
                    segments.append(stmt + ";")
                    size += len(stmt)
                    stmt = ""
                if size >= 12 * 1024**2:
                    send(tag, kind, start, segments)
                    start = seen
                    segments = []
                    size = 0
                stmt += ("," if stmt else prefix) + data
                seen += 1
            if stmt:
                segments.append(stmt + ";")
            if segments:
                send(tag, kind, start, segments)
            counts[kind] = seen
        expected = {
            "items": env["theorems"] + env["definitions"],
            "solutions": env["solutions"],
            "edges": env["edges"],
        }
        if counts != expected:
            raise ValueError(f"Source counts differ: {counts}, {expected}")
        for table, count in counts.items():
            q = (
                "SELECT count(*) AS n FROM library_items WHERE snapshot="
                + lit(snap)
                + " AND environment="
                + lit(rev)
                if table == "items"
                else f"SELECT count(*) AS n FROM library_{table} s JOIN library_items i ON i.snapshot=s.snapshot AND i.n=s."
                + ("item" if table == "solutions" else "parent")
                + " WHERE i.snapshot="
                + lit(snap)
                + " AND i.environment="
                + lit(rev)
            )
            if high - low + 1 == total:
                key = {"items": "n", "solutions": "item", "edges": "parent"}[table]
                q = f"SELECT count(*) AS n FROM library_{table} WHERE snapshot={lit(snap)} AND {key} BETWEEN {low} AND {high}"
            if select(q)[0]["n"] != count:
                raise ValueError("Hosted count mismatch: " + table)
        print("Hosted counts reconciled", tag, counts, flush=True)
    if not args.environment and args.binding == "DB":
        execute(
            "--command",
            "INSERT OR IGNORE INTO library_runs VALUES("
            + ",".join(
                map(
                    lit,
                    [
                        snap,
                        manifest["generated_at"],
                        json.dumps(manifest),
                        "complete metadata",
                    ],
                )
            )
            + ");",
            "--yes",
        )
    db.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument(
        "--binding", default="DB", choices=["DB", "CATALOGUE_A", "CATALOGUE_B"]
    )
    p.add_argument("--config", required=True)
    p.add_argument("--snapshot", required=True)
    p.add_argument("--store", default=".atlas/imports")
    p.add_argument("--remote", action="store_true")
    p.add_argument("--environment")
    main(p.parse_args())
