"""Build range-readable read indexes when the full Formalpedia catalogue exceeds D1 write capacity."""

import base64
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
from .records import ROOT, canonical, digest


def build(store, snap, config, *, pointers=None, previous=None):
    cfg = json.loads(Path(config).read_bytes())
    bucket = next(
        x["bucket_name"] for x in cfg["r2_buckets"] if x["binding"] == "ARCHIVE"
    )
    db = sqlite3.connect(f"file:{Path(store) / (snap + '.sqlite')}?mode=ro", uri=True)
    db.execute("pragma mmap_size=268435456")
    db.execute("pragma cache_size=-65536")
    db.create_function("b64", 1, lambda b: base64.b64encode(b).decode("ascii"))
    m = json.loads(
        db.execute("select value from info where key='manifest'").fetchone()[0]
    )
    prefix = "imports/formalpedia/index-v1/"

    def put(key, data):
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
                    bucket + "/" + prefix + key,
                    "--file",
                    f.name,
                    "--remote",
                ],
                check=True,
                stdout=subprocess.DEVNULL,
            )

    queries = {
        "items": "SELECT printf('%012d',n),n,atlas_id,kind,name,title,env,b64(body) FROM items ORDER BY n",
        "identities": "SELECT atlas_id AS key,n,NULL FROM items UNION ALL SELECT atlas_id AS key,item,sid FROM solutions ORDER BY key",
        "targets": "SELECT env||':'||uid,n FROM items ORDER BY env,uid",
        "solutions": "SELECT printf('%012d:',item)||sid,atlas_id,sid FROM solutions ORDER BY item,sid",
        "outgoing": "SELECT printf('%012d:%012d',e.parent,e.child),e.child,i.atlas_id,i.name,e.via FROM edges e JOIN items i ON i.n=e.child ORDER BY e.parent,e.child",
        "incoming": "SELECT printf('%012d:%012d',e.child,e.parent),e.parent,i.atlas_id,i.name,e.via FROM edges e JOIN items i ON i.n=e.parent ORDER BY e.child,e.parent",
    }
    if pointers:
        db.execute("ATTACH DATABASE ? AS refs", (str(pointers),))
        queries["items"] = (
            "SELECT printf('%012d',i.n),i.n,i.atlas_id,i.kind,i.name,i.title,i.env,p.path,p.offset,p.size,p.sha FROM items i JOIN refs.pointers p ON p.n=i.n ORDER BY i.n"
        )
        if previous:
            queries = {"items": queries["items"]}
    result = dict(
        snapshot=snap,
        environments={e["dir"]: e["mathlib_rev"] for e in m["environments"]},
        indexes=dict(previous["indexes"]) if previous else {},
    )
    with ThreadPoolExecutor(max_workers=3) as pool:
        expected = {
            k: sum(e[k] for e in m["environments"])
            for k in ["theorems", "definitions", "solutions", "edges"]
        }
        items = expected["theorems"] + expected["definitions"]
        counts = dict(
            items=items,
            targets=items,
            solutions=expected["solutions"],
            identities=items + expected["solutions"],
            incoming=expected["edges"],
            outgoing=expected["edges"],
        )
        for name, query in queries.items():
            entries = []
            batch = bytearray()
            rows = []
            refs = []
            jobs = []
            size = 0

            def send_batch():
                if not batch:
                    return
                h = digest(batch)
                jobs.append(pool.submit(put, h + ".bin", bytes(batch)))
                entries.extend(r + [h] for r in refs)
                refs.clear()
                batch.clear()
                if len(jobs) >= 3:
                    jobs.pop(0).result()

            def finish_block():
                if not rows:
                    return
                data = gzip.compress(
                    b"\n".join(v for _, v in rows), compresslevel=2, mtime=0
                )
                refs.append(
                    [rows[0][0], rows[-1][0], len(batch), len(data), digest(data)]
                )
                batch.extend(data)
                rows.clear()
                if len(batch) >= 16 * 1024**2:
                    send_batch()

            count = 0
            for row in db.execute(query):
                count += 1
                b = json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode()
                rows.append((row[0], b))
                size += len(b)
                if size >= 256 * 1024:
                    finish_block()
                    size = 0
            if count != counts[name]:
                raise ValueError("Portable index count mismatch: " + name)
            finish_block()
            send_batch()
            for job in jobs:
                job.result()
            index = canonical(entries)
            h = digest(index)
            put(h + ".json", index)
            result["indexes"][name] = h
            print("Read index", name, len(entries), flush=True)
    data = canonical(result)
    h = digest(data)
    put(h + ".json", data)
    db.close()
    return h
