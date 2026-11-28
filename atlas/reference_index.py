"""Locate catalogue records in immutable upstream byte ranges without retaining their prose or proofs."""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import sqlite3
import tempfile

from .formalpedia import RAW, fetch
from .records import digest


def offsets(store, snapshot, dest):
    filename = Path(store) / (snapshot + ".sqlite")
    with sqlite3.connect(f"file:{filename}?mode=ro", uri=True) as db:
        shards = list(
            db.execute(
                "SELECT env,path,sha,count FROM shards WHERE path LIKE 'index-%.jsonl' ORDER BY env,path"
            )
        )
        first = dict(db.execute("SELECT env,min(n) FROM items GROUP BY env"))
    work = []
    for tag, path, sha, count in shards:
        work.append((tag, path, sha, count, first[tag]))
        first[tag] += count

    def locate(part):
        tag, path, expected, count, start = part
        with (
            fetch(f"{RAW}/{snapshot}/envs/{tag}/{path}") as src,
            tempfile.TemporaryFile() as tmp,
        ):
            size = 0
            while chunk := src.read(262144):
                tmp.write(chunk)
                size += len(chunk)
            tmp.seek(0)
            blob = hashlib.sha1(f"blob {size}\0".encode(), usedforsecurity=False)
            with sqlite3.connect(f"file:{filename}?mode=ro", uri=True) as db:
                ids = db.execute(
                    "SELECT n,uid FROM items WHERE env=? AND n>=? ORDER BY n LIMIT ?",
                    (tag, start, count),
                )
                pointer = 0
                result = []
                for (n, uid), line in zip(ids, tmp, strict=True):
                    if json.loads(line)["id"] != uid:
                        raise ValueError("Upstream entry identity changed")
                    blob.update(line)
                    result.append((n, path, pointer, len(line), digest(line)))
                    pointer += len(line)
            if len(result) != count or blob.hexdigest() != expected:
                raise ValueError("Upstream shard or count differs: " + path)
            return result

    with sqlite3.connect(dest) as out, ThreadPoolExecutor(max_workers=5) as pool:
        out.execute(
            "CREATE TABLE pointers(n INTEGER PRIMARY KEY,path TEXT,offset INTEGER,size INTEGER,sha TEXT)"
        )
        for rows in pool.map(locate, work):
            out.executemany("INSERT INTO pointers VALUES(?,?,?,?,?)", rows)
            out.commit()
