"""Sorted, range-readable prefix index for an immutable public metadata generation."""

import gzip
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
from .records import ROOT, canonical, digest


def build(store, snapshot, config):
    file = Path(store) / (snapshot + ".sqlite")
    db = sqlite3.connect(f"file:{file}?mode=ro", uri=True)
    db.create_function("fold", 1, lambda v: (v or "").lower())
    manifest = json.loads(
        db.execute("SELECT value FROM info WHERE key='manifest'").fetchone()[0]
    )
    envs = {e["dir"]: e["mathlib_rev"] for e in manifest["environments"]}
    cfg = json.loads(Path(config).read_bytes())
    bucket = next(
        b["bucket_name"] for b in cfg["r2_buckets"] if b["binding"] == "ARCHIVE"
    )
    prefix = "imports/formalpedia/" + snapshot + "/search/"

    def put(name, data):
        with tempfile.NamedTemporaryFile() as f:
            f.write(data)
            f.flush()
            subprocess.run(
                [
                    str(ROOT / "site/node_modules/.bin/wrangler"),
                    "--config",
                    str(Path(config).resolve()),
                    "r2",
                    "object",
                    "put",
                    bucket + "/" + prefix + name,
                    "--file",
                    f.name,
                    "--remote",
                ],
                stdout=subprocess.DEVNULL,
                check=True,
            )

    rows = db.execute("""SELECT fold(name) AS key,n,atlas_id,kind,name,title,env FROM items
      UNION ALL SELECT fold(title),n,atlas_id,kind,name,title,env FROM items WHERE fold(name)<>fold(title) AND title IS NOT NULL AND title<>''
      ORDER BY 1,2""")
    buffer = []
    size = 0
    batch = bytearray()
    parts = []
    index = []

    def finish_batch():
        if not batch:
            return
        name = digest(batch) + ".bin"
        put(name, batch)
        index.extend([part + [name] for part in parts])
        batch.clear()
        parts.clear()

    def finish_block():
        if not buffer:
            return
        content = gzip.compress(
            b"\n".join(b for _, _, b in buffer), compresslevel=3, mtime=0
        )
        parts.append(
            [
                buffer[0][0],
                buffer[0][1],
                buffer[-1][0],
                buffer[-1][1],
                len(batch),
                len(content),
                digest(content),
            ]
        )
        batch.extend(content)
        buffer.clear()
        if len(batch) >= 12 * 1024**2:
            finish_batch()

    for row in rows:
        data = json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode()
        buffer.append((row[0], row[1], data))
        size += len(data)
        if size >= 256 * 1024:
            finish_block()
            size = 0
    finish_block()
    finish_batch()
    db.close()
    raw = canonical(dict(snapshot=snapshot, blocks=index, environments=envs))
    h = digest(raw)
    put(h + ".json", raw)
    return h
