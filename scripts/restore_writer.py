"""Restore a pinned Atlas private recovery archive into a frozen replacement writer."""

import argparse
import hashlib
import json
import sqlite3
import subprocess
import tempfile
import zipfile
from pathlib import Path

from case_snapshot import identifier
from cloud_private_recovery import attachments, restore_db
from native_operator import call


# One request to Cloudflare holds 100 MB at most. Wrangler puts up to 300 MB into a bucket.
REQUEST = 95_000_000


def put(config, digest, copy):
    """Place a large copy in the new private bucket, under the name that site/writer-copy.mjs gives it."""
    bucket = next(b["bucket_name"] for b in json.loads(Path(config).read_bytes())["r2_buckets"] if b["binding"] == "STAGING")
    with tempfile.NamedTemporaryFile() as file:
        file.write(copy)
        file.flush()
        subprocess.run([str(Path(__file__).resolve().parents[1] / "site/node_modules/.bin/wrangler"), "r2", "object", "put",
                        f"{bucket}/backups/native/writer/{digest}.json", "--remote", "--config", str(config), "--file", file.name], capture_output=True, check=True)


def document(source):
    """The form in which the writer reads a copy (site/writer-copy.mjs): one row on each line."""
    def dump(value):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    tables = ",\n".join(dump(name) + ":[\n" + ",\n".join(map(dump, rows)) + "\n]" for name, rows in sorted(source["data"].items()))
    return ('{"schema":' + dump(source["schema"]) + ',"data":{\n' + tables + "\n}}\n").encode()


def snapshot(db):
    db.row_factory = sqlite3.Row
    schema = [dict(row) for row in db.execute("""
        SELECT type,name,sql FROM sqlite_master
        WHERE sql IS NOT NULL AND substr(name,1,7) != 'sqlite_'
        ORDER BY type,name""")]
    data = {item["name"]: [dict(row) for row in db.execute(
        "SELECT * FROM " + identifier(item["name"]) + " ORDER BY rowid")]
        for item in schema if item["type"] == "table"}
    return {"schema": schema, "data": data}


def restore(bundle, expected_sha256, send, place=None):
    if hashlib.file_digest(bundle, "sha256").hexdigest() != expected_sha256:
        raise ValueError("Private archive differs from verified checkpoint")
    bundle.seek(0)
    with zipfile.ZipFile(bundle) as archive:
        db = restore_db(archive.read("writer.sql.gz"))
        try:
            files = sorted(set(attachments(db)))
            source = snapshot(db)
        finally:
            db.close()
        for owner, h in files:
            body = archive.read("objects/" + h)
            if hashlib.sha256(body).hexdigest() != h:
                raise ValueError("Recovery attachment differs")
            if send("restore-file/" + owner + "/" + h, body)["digest"] != h:
                raise ValueError("Destination attachment differs")
        copy = document(source)
        digest = hashlib.sha256(copy).hexdigest()
        if len(copy) > REQUEST:
            place(digest, copy)
        elif send("restore-copy/" + digest, copy)["digest"] != digest:
            raise ValueError("The recovery copy did not arrive")
        # The writer takes the copy over from its private storage and compares every row with it.
        restored = send("restore", {"digest": digest})
        if restored["rows"] != {table: len(rows) for table, rows in source["data"].items()}:
            raise ValueError("Destination writer differs")
    return {"digest": digest, "attachments": len(files), "rows": restored["rows"]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True)
    parser.add_argument("--recovery", required=True, type=Path)
    parser.add_argument("--sha256", required=True, help="Digest from the independent verified checkpoint")
    args = parser.parse_args()
    with args.recovery.open("rb") as source:
        print(json.dumps(restore(source, args.sha256, lambda op, data: call(args.config, op, data), lambda digest, copy: put(args.config, digest, copy))))
