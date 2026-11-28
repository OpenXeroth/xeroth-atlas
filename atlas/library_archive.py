"""Portable full metadata catalogue. Each independent gzip member has two hashes."""

from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
from .formalpedia import HEX
from .records import ROOT, canonical, digest


def path_for(snapshot):
    if not HEX.fullmatch(snapshot):
        raise ValueError("Pin a full snapshot")
    return "imports/formalpedia/" + snapshot + "/manifest.json"


def export(root, snapshot, config):
    root = Path(root).resolve()
    with sqlite3.connect(f"file:{root / 'catalogue.sqlite'}?mode=ro", uri=True) as db:
        if not db.execute(
            "SELECT 1 FROM generations WHERE snapshot=?", (snapshot,)
        ).fetchone():
            raise ValueError("Incomplete generation")
    file = root / (snapshot + ".sqlite")
    db = sqlite3.connect(f"file:{file}?mode=ro", uri=True)
    manifest = json.loads(
        db.execute("SELECT value FROM info WHERE key='manifest'").fetchone()[0]
    )
    db.close()
    cfg = json.loads(Path(config).read_bytes())
    bucket = next(
        v["bucket_name"] for v in cfg["r2_buckets"] if v["binding"] == "ARCHIVE"
    )
    command = [
        str(ROOT / "site/node_modules/.bin/wrangler"),
        "--config",
        str(Path(config).resolve()),
        "r2",
        "object",
        "put",
    ]

    def upload(key, data, media):
        with tempfile.NamedTemporaryFile() as tmp:
            tmp.write(data)
            tmp.flush()
            subprocess.run(
                command
                + [
                    bucket + "/" + key,
                    "--remote",
                    "--file",
                    tmp.name,
                    "--content-type",
                    media,
                ],
                stdout=subprocess.DEVNULL,
                check=True,
            )

    def chunk(pair):
        key, buf = pair
        compressed = gzip.compress(buf, compresslevel=3, mtime=0)
        upload(key, compressed, "application/gzip")
        return dict(
            path=key,
            bytes=len(compressed),
            sha256=digest(compressed),
            uncompressed_sha256=digest(buf),
            uncompressed_bytes=len(buf),
        )

    h = hashlib.sha256()
    with file.open("rb") as stream, ThreadPoolExecutor(max_workers=3) as executor:
        pending = []
        chunks = []
        index = 0
        while buf := stream.read(24 * 1024**2):
            h.update(buf)
            key = f"imports/formalpedia/{snapshot}/catalogue-{index:04d}-{digest(buf)}.sqlite.gz"
            pending.append(executor.submit(chunk, (key, buf)))
            index += 1
            if len(pending) == 3:
                chunks.append(pending.pop(0).result())
        chunks.extend(f.result() for f in pending)
    m = dict(
        schema_version="1.0",
        snapshot=snapshot,
        source_manifest=manifest,
        licensing="Apache-2.0",
        metadata_complete=True,
        artifact_coverage="Linked by source identity. Individual archive retention is recorded separately.",
        datasets_included=False,
        catalogue_sha256=h.hexdigest(),
        chunks=chunks,
    )
    upload(path_for(snapshot), canonical(m), "application/json")
    return m


def restore_library(store, destination, snapshot):
    m = json.loads(store.get(path_for(snapshot)))
    if m["snapshot"] != snapshot or not m["metadata_complete"]:
        raise ValueError("Wrong generation")
    dest = Path(destination)
    root = dest.parent
    root.mkdir(parents=True, exist_ok=True)
    if dest.exists():
        raise ValueError("Restore to a fresh database")
    h = hashlib.sha256()
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        stage = Path(tmp) / "catalogue.sqlite"
        with stage.open("wb") as out:
            for i, c in enumerate(m["chunks"]):
                if (
                    c["path"]
                    != f"imports/formalpedia/{snapshot}/catalogue-{i:04d}-{c['uncompressed_sha256']}.sqlite.gz"
                ):
                    raise ValueError("Invalid chunk path")
                data = store.get(c["path"])
                if len(data) != c["bytes"] or digest(data) != c["sha256"]:
                    raise ValueError("Catalogue download hash mismatch")
                data = gzip.decompress(data)
                if (
                    len(data) != c["uncompressed_bytes"]
                    or digest(data) != c["uncompressed_sha256"]
                ):
                    raise ValueError("Logical catalogue hash mismatch")
                out.write(data)
                h.update(data)
        if h.hexdigest() != m["catalogue_sha256"]:
            raise ValueError("Catalogue digest mismatch")
        db = sqlite3.connect(f"file:{stage}?mode=ro", uri=True)
        if (
            json.loads(
                db.execute("SELECT value FROM info WHERE key='manifest'").fetchone()[0]
            )
            != m["source_manifest"]
        ):
            raise ValueError("Source manifest mismatch")
        db.close()
        os.link(stage, dest)
    return h.hexdigest()
