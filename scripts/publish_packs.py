"""Upload verified immutable batches from a mounted or rsync-accessible pack directory."""

import argparse
import fcntl
from urllib.error import HTTPError
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas.formalpedia import HEX, formal_path, fetch  # noqa: E402
from atlas.records import canonical, digest, verify_artifact  # noqa: E402


def publish(args):
    if not HEX.fullmatch(args.snapshot):
        raise ValueError("Pin the export")
    snap = args.snapshot
    src = args.source.rstrip("/") + "/"
    cfg = json.loads(Path(args.config).read_bytes())
    bucket = next(
        x["bucket_name"] for x in cfg["r2_buckets"] if x["binding"] == "ARCHIVE"
    )
    prefix = "imports/formalpedia/" + snap + "/"

    def put(key, path, media):
        subprocess.run(
            [
                str(ROOT / "site/node_modules/.bin/wrangler"),
                "--config",
                str(Path(args.config).resolve()),
                "r2",
                "object",
                "put",
                bucket + "/" + prefix + key,
                "--file",
                str(path),
                "--content-type",
                media,
                "--remote",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )

    with fetch("https://archive.atlas.xeroth.ai/" + prefix + "manifest.json") as f:
        source = json.load(f)
    envs = {e["dir"] for e in source["source_manifest"]["environments"]}
    eligible = sum(
        e["theorems"] + e["definitions"] + e["solutions"]
        for e in source["source_manifest"]["environments"]
    )
    ledger = sqlite3.connect(args.ledger)
    ledger.executescript(
        "CREATE TABLE IF NOT EXISTS packs(snap TEXT,h TEXT,bytes INTEGER,members INTEGER,PRIMARY KEY(snap,h));CREATE TABLE IF NOT EXISTS paths(snap TEXT,path TEXT,h TEXT,PRIMARY KEY(snap,path));"
    )
    prior = {r[0] for r in ledger.execute("SELECT h FROM packs WHERE snap=?", (snap,))}
    ls = subprocess.check_output(["rsync", "--list-only", src], text=True)
    completion = None
    if any(line.endswith(" completion.json") for line in ls.splitlines()):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "completion.json"
            subprocess.run(["rsync", "-a", src + "completion.json", str(f)], check=True)
            completion = json.loads(f.read_bytes())
            if completion["snapshot"] != snap or completion["eligible"] != eligible:
                raise ValueError("Coverage receipt differs")
    pending = sorted(
        {
            x.rsplit(None, 1)[-1]
            for x in ls.splitlines()
            if re.search(r" [0-9a-f]{64}\.zip$", x)
        }
        - {h + ".zip" for h in prior}
    )

    def upload(name):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / name
            subprocess.run(["rsync", "-a", src + name, str(file)], check=True)
            size = file.stat().st_size
            if size > 50 * 1024**2 or digest(file.read_bytes()) + ".zip" != name:
                raise ValueError("Pack identity differs")
            with zipfile.ZipFile(file) as z:
                info = z.getinfo("atlas-receipts.jsonl")
                if info.file_size > 16 * 1024**2:
                    raise ValueError("Oversize receipt catalogue")
                receipts = [json.loads(s) for s in z.read(info).splitlines()]
                names = {r["path"] for r in receipts}
                if len(names) != len(receipts) or sorted(z.namelist()) != sorted(
                    [*names, info.filename]
                ):
                    raise ValueError("Unexpected pack members")
                for r in receipts:
                    e = r["path"].split("/")[1]
                    if e not in envs:
                        raise ValueError("Unlisted environment")
                    group = {
                        "proof": "Solutions",
                        "definition": "Definitions",
                        "formal_statement": "Theorems",
                    }[r["purpose"]]
                    formal_path(r["path"], e, group)
                    if z.getinfo(r["path"]).file_size > 2 * 1024**2:
                        raise ValueError("Oversize member")
                    data = z.read(r["path"])
                    verify_artifact(r, data)
                    head, _, body = data.partition(b"\n\n")
                    if r["source"].encode() not in head or (
                        r["upstream_body_sha256"]
                        and digest(body) != r["upstream_body_sha256"]
                    ):
                        raise ValueError("Pinned formal source differs")
            put("packs/" + name, file, "application/zip")
            return name[:-4], size, names

    def report():
        packs = [
            dict(path=prefix + "packs/" + h + ".zip", sha256=h, bytes=b, members=n)
            for h, b, n in ledger.execute(
                "SELECT h,bytes,members FROM packs WHERE snap=? ORDER BY h", (snap,)
            )
        ]
        try:
            with fetch(
                "https://archive.atlas.xeroth.ai/" + prefix + "coverage.json"
            ) as f:
                initial = json.load(f)
        except HTTPError as exc:
            if exc.code != 404:
                raise
            initial = {}

        originals = initial.get("objects", [])
        count = ledger.execute(
            "SELECT COUNT(*) FROM paths WHERE snap=?", (snap,)
        ).fetchone()[0]
        for o in originals:
            if not ledger.execute(
                "SELECT 1 FROM paths WHERE snap=? AND path=?", (snap, o["path"])
            ).fetchone():
                count += 1
        data = canonical(
            dict(
                snapshot=snap,
                eligible=eligible,
                retained=count,
                pending=eligible - count - sum(completion["exceptions"].values())
                if completion
                else eligible - count,
                exceptions=completion["exceptions"] if completion else {},
                objects=originals,
                packs=packs,
                checked_at=datetime.now(timezone.utc).isoformat(),
            )
        )
        with tempfile.NamedTemporaryFile() as f:
            f.write(data)
            f.flush()
            put("coverage-" + digest(data) + ".json", f.name, "application/json")
            put("coverage.json", f.name, "application/json")
        print("Public formal files", count, "of", eligible, flush=True)

    with ThreadPoolExecutor(max_workers=3) as pool:
        for i, (h, size, names) in enumerate(pool.map(upload, pending)):
            with ledger:
                ledger.executemany(
                    "INSERT OR IGNORE INTO paths VALUES(?,?,?)",
                    ((snap, n, h) for n in names),
                )
                ledger.execute(
                    "INSERT INTO packs VALUES(?,?,?,?)", (snap, h, size, len(names))
                )
            if i % 8 == 0:
                report()
    if pending or completion:
        report()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in ("source", "snapshot", "config", "ledger"):
        p.add_argument("--" + name, required=True)
    args = p.parse_args()
    with open(args.ledger + ".lock", "a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            sys.exit(0)
        publish(args)
