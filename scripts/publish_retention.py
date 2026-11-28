"""Archive a bounded verified batch and expose exactly which formal paths it covers."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas.archive import Local, objectkey  # noqa: E402
from atlas.formalpedia import HEX  # noqa: E402
from atlas.records import canonical, digest  # noqa: E402


def publish(args):
    if not HEX.fullmatch(args.snapshot):
        raise ValueError("Invalid snapshot")
    snap = args.snapshot
    root = Path(args.store)
    local = Local(args.archive)
    db = sqlite3.connect(
        f"file:{root / (snap + '-artifacts.sqlite')}?mode=ro", uri=True
    )
    library = sqlite3.connect(f"file:{root / (snap + '.sqlite')}?mode=ro", uri=True)
    source = json.loads(
        library.execute("SELECT value FROM info WHERE key='manifest'").fetchone()[0]
    )
    eligible = sum(
        e["theorems"] + e["definitions"] + e["solutions"]
        for e in source["environments"]
    )
    cfg = json.loads(Path(args.config).read_bytes())
    bucket = next(
        x["bucket_name"] for x in cfg["r2_buckets"] if x["binding"] == "ARCHIVE"
    )

    def put(key, file, media):
        subprocess.run(
            [
                str(ROOT / "site/node_modules/.bin/wrangler"),
                "--config",
                str(Path(args.config).resolve()),
                "r2",
                "object",
                "put",
                bucket + "/" + key,
                "--file",
                str(file),
                "--content-type",
                media,
                "--remote",
            ],
            stdout=subprocess.DEVNULL,
            check=True,
        )

    found = []
    for path, upstream, purpose, body_hash, h, size, reason in db.execute(
        "SELECT path,url,purpose,expected,sha,bytes,reason FROM receipts JOIN paths USING(path) WHERE status='retained' ORDER BY path"
    ):
        f = local.path(objectkey(h))
        data = f.read_bytes()
        if digest(data) != h or len(data) != size:
            raise ValueError("Archived file differs")
        put(objectkey(h), f, "text/plain; charset=utf-8")
        found.append(
            dict(
                path=path,
                url=upstream,
                purpose=purpose,
                upstream_body_sha256=body_hash,
                archive_object=objectkey(h),
                sha256=h,
                bytes=size,
                verification=reason,
            )
        )
    report = dict(
        snapshot=snap,
        eligible=eligible,
        retained=len(found),
        pending=eligible - len(found),
        checked_at=datetime.now(timezone.utc).isoformat(),
        objects=found,
    )
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / "coverage.json"
        f.write_bytes(canonical(report))
        prefix = "imports/formalpedia/" + snap + "/"
        put(
            prefix + "coverage-" + digest(f.read_bytes()) + ".json",
            f,
            "application/json",
        )
        put(prefix + "coverage.json", f, "application/json")
    return {k: v for k, v in report.items() if k != "objects"}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--snapshot", required=True)
    p.add_argument("--config", required=True)
    p.add_argument("--store", default=".atlas/imports")
    p.add_argument("--archive", default=".atlas/archive")
    print(json.dumps(publish(p.parse_args())))
